#include "cloudtrace/shared_adapter.hpp"
#include "cloudtrace/conversion.hpp"
#include "cloudtrace/pointcloud_processing.hpp"
#include <iostream>
#include <future>
#include <thread>
using namespace cloudtrace;
void check(bool b, const char* why) { if (!b) throw std::runtime_error(why); }
struct Fake : RosAdapter {
  unsigned created = 0; std::vector<Sink> sinks; std::vector<std::weak_ptr<void>> handles;
  std::vector<bool> modes;
  bool fail_next = false;
  std::string name = "ros2";
  std::string middleware() const override { return name; }
  bool ready() const override { return true; }
  Json::Value topics() override { return {}; }
  bool supports(const std::string&) override { return true; }
  void stop() override {}
  std::shared_ptr<RosPublisher> advertise(const std::string&, const std::string&) override { return {}; }
  std::shared_ptr<void> subscribe(const std::string&, const std::string&, const std::string&, const std::string&,
                                  Sink sink, bool incremental) override {
    if (fail_next) { fail_next = false; throw std::runtime_error("reader unavailable"); }
    modes.push_back(incremental);
    ++created; sinks.push_back(sink); auto handle = std::make_shared<int>(1); handles.push_back(handle); return handle;
  }
};
void cloud_modes() {
  auto raw = std::make_shared<Fake>();
  SharedAdapter adapter(raw);
  auto frame = text_frame(Json::Value("cloud"));
  unsigned calls = 0;
  auto join = [&](bool deltas) {
    return adapter.subscribe("/cloud", "sensor_msgs/msg/PointCloud2", "auto", "auto",
                             [&](FramePtr) { ++calls; }, deltas);
  };
  auto depth = [&] { return adapter.metrics()["streams"][0]["cloud_history_depth"].asUInt(); };
  auto plain = join(false);
  check(depth() == 1 && !raw->modes.back(), "ordinary ROS2 clouds use depth one");
  raw->fail_next = true;
  bool rejected = false;
  try { join(true); } catch (const std::runtime_error&) { rejected = true; }
  check(rejected && depth() == 1 && !raw->handles[0].expired(), "failed upgrade leaves original reader alive");
  raw->sinks[0](frame);
  auto first = join(true);
  auto second = join(true);
  check(calls == 3 && raw->created == 2 && raw->modes.back() && raw->handles[0].expired(),
        "upgrade once, preserve latest snapshot, release shallow reader");
  check(depth() == cloud_burst_depth && adapter.metrics()["shared_streams"].asUInt() == 1,
        "mixed clients share one burst reader");
  raw->sinks[0](frame);
  check(calls == 3, "ignore retired reader callback");
  raw->sinks[1](frame);
  check(calls == 6, "all clients receive upgraded stream");
  first.reset();
  check(raw->created == 2 && depth() == cloud_burst_depth, "no early downgrade");
  second.reset();
  check(raw->created == 3 && depth() == 1 && raw->handles[1].expired(), "restore shallow reader once");
  raw->sinks[1](frame);
  raw->sinks[2](frame);
  check(calls == 7, "ordinary client remains active after downgrade");
  plain.reset();
  auto delta = join(true);
  auto latest = join(false);
  check(raw->created == 4 && raw->modes.back() && depth() == cloud_burst_depth, "delta-first sharing");
  raw->fail_next = true;
  delta.reset();
  check(depth() == cloud_burst_depth && !raw->handles.back().expired(), "failed downgrade keeps reader");
  latest.reset();
  delta = join(true);
  delta.reset();
  check(raw->created == 5 && raw->handles.back().expired() && adapter.metrics()["shared_streams"].asUInt() == 0,
        "no replacement when final client leaves");
  raw->name = "ros1";
  plain = join(false);
  delta = join(true);
  delta.reset();
  check(raw->created == 6 && !raw->handles.back().expired(), "ROS1 always shares its fixed-depth subscription");
}
struct Field { std::string name; uint32_t offset; uint8_t datatype; uint32_t count; };
struct Cloud {
  struct { std::string frame_id = "map"; } header;
  uint32_t height = 2, width = 2, point_step = 16, row_step = 36;
  bool is_bigendian = false, is_dense = false;
  std::vector<Field> fields{{"x",0,7,1},{"y",4,7,1},{"z",8,7,1},{"intensity",12,7,1}};
  std::vector<uint8_t> data = std::vector<uint8_t>(72, 0xCD);
};
Cloud cloud(bool big) {
  Cloud c; c.is_bigendian = big;
  const float points[4][4] = {{.1f,.1f,.1f,42},{.2f,.2f,.2f,43},{2,2,2,44},{-1,-1,-1,45}};
  for (int i = 0; i < 4; ++i) for (int j = 0; j < 4; ++j) {
    auto* dest = c.data.data() + (i/2)*36+(i%2)*16+j*4;
    std::memcpy(dest, &points[i][j], 4); if (big) std::reverse(dest, dest+4);
  }
  return c;
}
int main() {
  cloud_modes();
  auto raw = std::make_shared<Fake>(); SharedAdapter adapter(raw);
  FramePtr a, b; unsigned calls = 0;
  auto one = adapter.subscribe("/points","pc","auto","auto",[&](FramePtr f){ a=f; });
  auto f = converted("/points", [] { return text_frame(Json::Value(Json::objectValue)); });
  raw->sinks[0](f);
  auto two = adapter.subscribe("/points","pc","auto","auto",[&](FramePtr f){ b=f; ++calls; });
  check(raw->created == 1 && a == b && b == f, "one upstream, shared bytes, immediate replay");
  auto other = adapter.subscribe("/points","pc","reliable","auto",[](FramePtr){});
  check(raw->created == 2, "different QoS isolated");
  one.reset(); raw->sinks[0](f); check(calls==2, "remaining client survives unsubscribe");
  auto stats=adapter.metrics(); check(stats["shared_streams"].asUInt64()==2, "stream metrics");
  auto error=converted("/points", []()->FramePtr { throw std::length_error("oversize"); });
  raw->sinks[0](error); raw->sinks[0](error);
  check(b->conversion_error && calls==3, "error delivered once per second");
  raw->sinks[0](f); check(b==f, "valid sample recovers after error");
  two.reset(); other.reset();
  check(raw->handles[0].expired() && raw->handles[1].expired(), "upstream released after final client");
  check(adapter.metrics()["shared_streams"].asUInt64()==0 && adapter.metrics()["snapshot_bytes"].asUInt64()==0, "metrics and cache release");
  // Concurrent callback/attach/detach, matching real ROS/network threads.
  auto keep=adapter.subscribe("/race","pc","auto","auto",[](FramePtr){});
  auto emit=raw->sinks.back();
  std::thread writer([&]{ for(int i=0;i<10000;++i) emit(f); });
  for(int i=0;i<1000;++i) { auto h=adapter.subscribe("/race","pc","auto","auto",[](FramePtr){}); adapter.metrics(); }
  writer.join(); keep.reset();
  // The last lease must own the upstream handle even during a slow callback.
  std::promise<void> entered, resume;
  auto gate = resume.get_future();
  auto slow = adapter.subscribe("/slow","pc","auto","auto",[&](FramePtr){
    entered.set_value();
    gate.wait_for(std::chrono::seconds(5));
  });
  auto slow_handle = raw->handles.back();
  std::thread callback([&]{ raw->sinks.back()(f); });
  entered.get_future().wait();
  slow.reset();
  const bool released = slow_handle.expired();
  resume.set_value();
  callback.join();
  check(released, "upstream released by last lease while a callback is still active");
  // A replay callback can query metrics and dispose itself on exception.
  auto base = adapter.subscribe("/replay","pc","auto","auto",[](FramePtr){});
  raw->sinks.back()(f);
  bool caught = false;
  try {
    adapter.subscribe("/replay","pc","auto","auto",[&](FramePtr) {
      check(adapter.metrics()["streams"][0]["clients"].asUInt() == 2, "metrics during replay");
      throw std::logic_error("test callback");
    });
  } catch (const std::logic_error&) { caught = true; }
  check(caught && adapter.metrics()["streams"][0]["clients"].asUInt()==1, "failed replay cleans up lease");
  base.reset();
  for(bool big : {false,true}) {
    auto c=cloud(big); PointEncoder untouched(PointOptions{});
    check(untouched.encode(c,"/pc",stamp(1,2))->bytes==pointcloud(c,"/pc",stamp(1,2))->bytes, "default wire exact including padding");
    auto padded = c;
    padded.fields.push_back({"",0,0,0});
    check(pointcloud(padded,"/pc",stamp(1,2))->bytes == pointcloud(c,"/pc",stamp(1,2))->bytes,
          "ignore only all-zero PointField placeholders");
    padded.fields.back().name = "intensity2";
    check(converted("/pc", [&]{ return pointcloud(padded,"/pc",stamp(1,2)); })->conversion_error,
          "invalid named PointField still rejected");
    PointOptions options; options.voxel=1; options.crop=true; options.bounds={0,0,0,3,3,3};
    auto reduced=filter_points(c,options);
    check(reduced.height==1 && reduced.width==2 && reduced.row_step==32, "voxel and crop dimensions");
    check(std::equal(reduced.data.begin(),reduced.data.begin()+16,c.data.begin()), "first record incl intensity retained");
    check(std::equal(reduced.data.begin()+16,reduced.data.end(),c.data.begin()+36), "row padding excluded");
    check(reduced.is_bigendian==big && reduced.fields.size()==4, "endianness and fields retained");
    PointOptions rate; rate.rate=1; PointEncoder limited(rate);
    check(!limited.encode(c,"/pc",stamp(0,0))->throttled && limited.encode(c,"/pc",stamp(0,0))->throttled, "rate limit before encoding");
    options.bounds={10,10,10,20,20,20}; check(filter_points(c,options).width==0, "empty crop valid");
    c.fields[0].datatype=6;
    auto failed=converted("/pc", [&]{ return pointcloud(filter_points(c,options),"/pc",stamp(0,0)); });
    check(failed->conversion_error, "unsupported XYZ types produce error");
  }
  // Cache memory is globally bounded and reclaimed with stream ownership.
  std::vector<std::shared_ptr<void>> leases;
  for (int i=0;i<6;++i) {
    leases.push_back(adapter.subscribe("/large"+std::to_string(i),"pc","auto","auto",[](FramePtr){}));
    auto large=std::make_shared<Frame>(); large->bytes.resize(16*1024*1024);
    raw->sinks.back()(large);
  }
  check(adapter.metrics()["snapshot_bytes"].asUInt64()<=64*1024*1024, "global snapshot byte bound");
  // Both ROS adapters retain this frame through ReplayStream, independently
  // of the shared cloud cache. Late clients must still get its merged TF.
  auto tf = adapter.subscribe("/tf_static","tf2_msgs/msg/TFMessage","auto","auto",[](FramePtr){});
  auto retained = text_frame(Json::Value("static snapshot"));
  raw->sinks.back()(retained);
  FramePtr replay;
  auto late = adapter.subscribe("/tf_static","tf2_msgs/msg/TFMessage","auto","auto",
      [&](FramePtr frame){ replay = std::move(frame); });
  check(replay == retained, "static TF replay with saturated point cloud cache");
  check(adapter.metrics()["snapshot_bytes"].asUInt64() == 64*1024*1024, "no extra snapshot allocation");
  tf.reset(); late.reset();
  leases.clear(); check(adapter.metrics()["snapshot_bytes"].asUInt64()==0, "large cache reclaimed");
  PointOptions excluded; excluded.topics="/other"; excluded.voxel=1;
  PointEncoder selection(excluded); auto original=cloud(false);
  check(selection.encode(original,"/pc",stamp(0,0))->bytes==pointcloud(original,"/pc",stamp(0,0))->bytes, "unselected topics untouched");
  setenv("CLOUDTRACE_POINTCLOUD_MAX_HZ","nan",1);
  bool invalid=false; try { PointOptions::environment(); } catch(const std::invalid_argument&) { invalid=true; }
  unsetenv("CLOUDTRACE_POINTCLOUD_MAX_HZ"); check(invalid,"invalid process settings rejected");
  Outbox box; auto active=std::make_shared<std::atomic_bool>(true);
  box.data("/a",f,active); box.data("/a",f,active);
  check(box.stats()["replaced_frames"].asUInt64()==1 && box.stats()["data_topics"].asUInt64()==1, "queue diagnostics");
  std::cout << "Sharing, replay, QoS isolation, cleanup, races, errors, endian filtering, fidelity and rate limits passed\n";
}
