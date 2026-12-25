#pragma once
#include "cloudtrace/adapter.hpp"
#include <algorithm>
#include <chrono>
#include <stdexcept>
#include <tuple>

namespace cloudtrace {
// Share only identical requested topic/type/QoS. auto and explicit QoS stay
// separate, since auto is resolved by the ROS adapter at creation time.
class SharedAdapter final : public RosAdapter {
  using Clock = std::chrono::steady_clock;
  using Key = std::tuple<std::string, std::string, std::string, std::string>;
  struct Stream {
    std::mutex mutex;
    std::map<uint64_t, std::shared_ptr<LatestSink>> sinks;
    FramePtr latest;
    // Both ROS adapters already own the merged /tf_static snapshot through
    // ReplayStream. Refer to that frame without reserving a second cache slot.
    const bool static_tf;
    std::weak_ptr<const Frame> static_snapshot;
    std::shared_ptr<std::atomic_size_t> cache_bytes;
    uint64_t next = 0, received = 0, encoded = 0, errors = 0, throttled = 0, bytes = 0;
    uint64_t generation = 0;
    unsigned cloud_depth = 0;
    double conversion_ms = 0, max_conversion_ms = 0;
    Clock::time_point started = Clock::now(), last{}, last_error{};
    std::string error;
    Stream(std::shared_ptr<std::atomic_size_t> budget, bool is_static)
        : static_tf(is_static), cache_bytes(std::move(budget)) {}
    ~Stream() { if (latest) cache_bytes->fetch_sub(latest->bytes.size()); }
    FramePtr snapshot() const { return static_tf ? static_snapshot.lock() : latest; }
    void publish(uint64_t reader, FramePtr frame) {
      std::unique_lock<std::mutex> lock(mutex);
      if (reader != generation) return;  // A replaced DDS reader can still have a callback in flight.
      ++received; last = Clock::now();
      if (frame->throttled) { ++throttled; return; }
      conversion_ms += frame->conversion_ms;
      max_conversion_ms = std::max(max_conversion_ms, frame->conversion_ms);
      if (frame->conversion_error) {
        ++errors; error = frame->bytes;
        if (last_error != Clock::time_point{} && last - last_error < std::chrono::seconds(1)) return;
        last_error = last;
      } else {
        ++encoded; bytes += frame->bytes.size();
        if (static_tf) {
          static_snapshot = frame;
        } else {
          if (latest) { cache_bytes->fetch_sub(latest->bytes.size()); latest.reset(); }
          const auto size = frame->bytes.size();
          const auto previous = cache_bytes->fetch_add(size);
          if (previous + size <= 64 * 1024 * 1024) latest = frame;
          else cache_bytes->fetch_sub(size);
        }
      }
      const auto sequence = received;
      std::vector<std::shared_ptr<LatestSink>> targets;
      targets.reserve(sinks.size());
      for (const auto& item : sinks) targets.push_back(item.second);
      lock.unlock();
      for (const auto& target : targets) target->deliver(sequence, frame);
    }
  };
  // A ROS callback can retain Stream but never the upstream subscription.
  // Only the I/O-side leases own the entry and therefore release the handle.
  struct Entry {
    std::shared_ptr<Stream> stream;
    std::shared_ptr<void> upstream;
    // Only ROS 2 clouds need a different reader when the first/last delta
    // consumer joins/leaves. Keep the stream, cache and client leases intact.
    std::function<std::shared_ptr<void>(Sink, bool)> open_cloud;
    std::mutex leases;
    unsigned incremental_clients = 0;

    Sink sink(uint64_t reader) const {
      return [weak = std::weak_ptr<Stream>(stream), reader](FramePtr frame) {
        if (auto s = weak.lock()) s->publish(reader, std::move(frame));
      };
    }

    // Serialize changes with leases, never hold the callback lock across ROS calls.
    void set_cloud_mode(bool incremental) {
      const unsigned depth = incremental ? cloud_burst_depth : 1u;
      if (!open_cloud || stream->cloud_depth == depth) return;
      // Initial transient-local samples may arrive before subscribe() returns.
      const auto reader = upstream ? stream->generation + 1 : stream->generation;
      auto replacement = open_cloud(sink(reader), incremental);
      if (!replacement) throw std::runtime_error("ROS 2 point cloud subscription failed");
      {
        std::lock_guard<std::mutex> lock(stream->mutex);
        stream->generation = reader;
        stream->cloud_depth = depth;
      }
      upstream = std::move(replacement);
    }
  };
  struct Lease {
    std::shared_ptr<Entry> entry;
    uint64_t id = 0;
    bool incremental = false;
    ~Lease() {
      if (!entry) return;
      std::lock_guard<std::mutex> guard(entry->leases);
      {
        std::lock_guard<std::mutex> lock(entry->stream->mutex);
        entry->stream->sinks.erase(id);
        if (!incremental) return;
        --entry->incremental_clients;
        if (entry->incremental_clients || entry->stream->sinks.empty()) return;
      }
      // A failed downgrade is safe: keep the deeper reader for remaining clients.
      try { entry->set_cloud_mode(false); } catch (const std::exception&) {}
    }
  };
 public:
  explicit SharedAdapter(std::shared_ptr<RosAdapter> adapter) : adapter_(std::move(adapter)) {}
  std::string middleware() const override { return adapter_->middleware(); }
  bool ready() const override { return adapter_->ready(); }
  Json::Value topics() override { return adapter_->topics(); }
  bool supports(const std::string& type) override { return adapter_->supports(type); }
  std::shared_ptr<RosPublisher> advertise(const std::string& topic, const std::string& type) override {
    return adapter_->advertise(topic, type);
  }
  void stop() override { adapter_->stop(); }
  std::shared_ptr<void> subscribe(const std::string& topic, const std::string& type,
      const std::string& reliability, const std::string& durability, Sink sink, bool incremental = false) override {
    auto slot = std::make_shared<LatestSink>(std::move(sink));
    auto lease = std::make_shared<Lease>();
    std::unique_lock<std::mutex> lock(mutex_);
    for (auto it = entries_.begin(); it != entries_.end();) {
      if (it->second.expired()) it = entries_.erase(it); else ++it;
    }
    const Key key{topic, type, reliability, durability};
    auto found = entries_.find(key);
    auto entry = found == entries_.end() ? nullptr : found->second.lock();
    if (!entry) {
      if (entries_.size() >= 64) throw std::length_error("Shared stream limit reached (64)");
      entry = std::make_shared<Entry>();
      entry->stream = std::make_shared<Stream>(cache_bytes_,
        topic == "/tf_static" && type == "tf2_msgs/msg/TFMessage");
      if (type == "sensor_msgs/msg/PointCloud2" && adapter_->middleware() == "ros2") {
        entry->open_cloud = [adapter = adapter_, topic, type, reliability, durability](Sink target, bool deltas) {
          return adapter->subscribe(topic, type, reliability, durability, std::move(target), deltas);
        };
      } else {
        entry->upstream = adapter_->subscribe(topic, type, reliability, durability, entry->sink(0), incremental);
      }
      entries_[key] = entry;
    }
    auto& stream = *entry->stream;
    std::unique_lock<std::mutex> guard(entry->leases);
    entry->set_cloud_mode(incremental || entry->incremental_clients != 0);
    std::unique_lock<std::mutex> stream_lock(stream.mutex);
    lease->id = ++stream.next;
    stream.sinks.emplace(lease->id, slot);
    lease->entry = entry;
    lease->incremental = incremental && entry->open_cloud;
    if (lease->incremental) ++entry->incremental_clients;
    const auto snapshot = stream.snapshot();
    const auto sequence = stream.received;
    stream_lock.unlock();
    guard.unlock();
    lock.unlock();
    if (snapshot) slot->deliver(sequence, snapshot);
    return lease;
  }
  Json::Value metrics() override {
    std::lock_guard<std::mutex> lock(mutex_);
    Json::Value result, streams(Json::arrayValue);
    const auto now = Clock::now();
    for (const auto& item : entries_) if (auto owner = item.second.lock()) {
      const auto& entry = owner->stream;
      std::lock_guard<std::mutex> stream_lock(entry->mutex);
      Json::Value j;
      j["topic"] = std::get<0>(item.first); j["type"] = std::get<1>(item.first);
      j["reliability"] = std::get<2>(item.first); j["durability"] = std::get<3>(item.first);
      j["clients"] = Json::UInt64(entry->sinks.size());
      if (entry->cloud_depth) j["cloud_history_depth"] = entry->cloud_depth;
      j["received"] = Json::UInt64(entry->received); j["encoded"] = Json::UInt64(entry->encoded);
      j["conversion_errors"] = Json::UInt64(entry->errors); j["throttled"] = Json::UInt64(entry->throttled);
      j["encoded_bytes"] = Json::UInt64(entry->bytes);
      const auto elapsed = std::chrono::duration<double>(now - entry->started).count();
      j["received_hz_average"] = entry->received / std::max(elapsed, .001);
      j["encoded_bytes_per_second_average"] = entry->bytes / std::max(elapsed, .001);
      j["conversion_ms_average"] = entry->conversion_ms / std::max(uint64_t(1), entry->received - entry->throttled);
      j["conversion_ms_max"] = entry->max_conversion_ms;
      j["last_received_age_ms"] = entry->received ? Json::Value(std::chrono::duration<double, std::milli>(now - entry->last).count()) : Json::Value();
      j["last_error"] = entry->error.empty() ? Json::Value() : parse(entry->error)["error"];
      j["snapshot_cached"] = bool(entry->snapshot());
      streams.append(j);
    }
    result["streams"] = streams; result["shared_streams"] = streams.size();
    result["snapshot_bytes"] = Json::UInt64(cache_bytes_->load());
    result["max_shared_streams"] = 64; result["max_snapshot_bytes"] = 64 * 1024 * 1024;
    return result;
  }
 private:
  std::shared_ptr<RosAdapter> adapter_;
  std::mutex mutex_;
  std::map<Key, std::weak_ptr<Entry>> entries_;
  std::shared_ptr<std::atomic_size_t> cache_bytes_ = std::make_shared<std::atomic_size_t>(0);
};
} // namespace cloudtrace
