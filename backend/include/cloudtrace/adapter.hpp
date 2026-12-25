#pragma once
#include "cloudtrace/protocol.hpp"
#include <functional>
namespace cloudtrace {
using Sink = std::function<void(FramePtr)>;

// Snapshot replay and live frames may race. Serialize per client, coalescing
// to the latest frame without ever invoking client code under a stream lock.
class LatestSink {
 public:
  explicit LatestSink(Sink sink) : sink_(std::move(sink)) {}
  void deliver(uint64_t sequence, FramePtr frame) {
    std::unique_lock<std::mutex> lock(mutex_);
    if (sequence <= sequence_) return;
    sequence_ = sequence;
    if (busy_) { pending_ = std::move(frame); return; }
    busy_ = true;
    while (frame) {
      lock.unlock();
      try { sink_(std::move(frame)); }
      catch (...) {
        lock.lock();
        busy_ = false;
        pending_.reset();
        throw;
      }
      lock.lock();
      frame = std::move(pending_);
    }
    busy_ = false;
  }
 private:
  Sink sink_;
  std::mutex mutex_;
  uint64_t sequence_ = 0;
  bool busy_ = false;
  FramePtr pending_;
};

class RosPublisher {
 public:
  virtual ~RosPublisher() = default;
  virtual size_t subscribers() const = 0;
  // Returns after local middleware submission, not remote execution.
  virtual void publish(const Json::Value& message) = 0;
};
class RosAdapter {
 public:
  virtual ~RosAdapter() = default;
  virtual std::string middleware() const = 0;
  virtual bool ready() const = 0;
  virtual Json::Value topics() = 0;
  virtual Json::Value metrics() { return Json::Value(Json::objectValue); }
  virtual bool supports(const std::string& type) = 0;
  virtual std::shared_ptr<void> subscribe(const std::string& topic, const std::string& type,
                                         const std::string& reliability, const std::string& durability,
                                         Sink sink, bool incremental = false) = 0;
  virtual std::shared_ptr<RosPublisher> advertise(const std::string& topic, const std::string& type) = 0;
  virtual void stop() = 0;
};
std::shared_ptr<RosAdapter> make_adapter();
}  // namespace cloudtrace
