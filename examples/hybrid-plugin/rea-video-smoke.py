import os, sys, pathlib, tempfile, subprocess, json,time
root=pathlib.Path(tempfile.mkdtemp(prefix="limix-rea-video-test-"))
inp=root/"input";out=root/"reports";inp.mkdir();out.mkdir()
video=inp/"demo space.mp4"
ffmpeg=r"C:\ffmpeg\bin"
subprocess.run([ffmpeg+r"\ffmpeg.exe","-hide_banner","-loglevel","error","-f","lavfi","-i","testsrc2=size=320x240:rate=12","-t","3","-c:v","libx264","-pix_fmt","yuv420p",str(video)],check=True)
exe=pathlib.Path(os.environ["APPDATA"])/"limixbot"/"limix-tools"/"bin"/"rea-video.exe"
server=pathlib.Path(r"F:\Tool tu build\Limix Bot\examples\hybrid-plugin\rea-video-server.mjs")
p=subprocess.Popen(["node",str(server),"--input-root",str(inp),"--report-root",str(out),"--exe",str(exe),"--ffmpeg-dir",ffmpeg],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding="utf-8")
n=0
def rpc(method,params):
 global n
 n+=1
 p.stdin.write(json.dumps(dict(jsonrpc="2.0",id=n,method=method,params=params))+"\n");p.stdin.flush()
 line=p.stdout.readline()
 if not line: raise RuntimeError(p.stderr.read())
 res=json.loads(line)
 assert res["id"]==n,res
 return res.get("result",res)
def call(name,args):return rpc("tools/call",dict(name=name,arguments=args))
def data(result):
 assert not result.get("isError"),result
 return json.loads(result["content"][0]["text"])
try:
 print("init",rpc("initialize",{}),flush=True)
 assert len(rpc("tools/list",{})["tools"])==8
 assert not data(call("rea_video_local_capabilities",{}))["ready"]
 assert call("rea_video_start_full",{"file":"demo space.mp4"}).get("isError")
 for file in ["../demo space.mp4",str(video),"missing.mp4","demo space.mp4:stream"]:
  assert call("rea_video_probe",{"file":file}).get("isError")
 assert call("rea_video_probe",{"file":"demo space.mp4","flags":["--vlm"]}).get("isError")
 v=data(call("rea_video_probe",{"file":"demo space.mp4"}))
 assert v["duration"]==3 and v["width"]==320,v
 print("probe & scope PASS",v,flush=True)
 started=data(call("rea_video_start",{"file":"demo space.mp4"}))
 jid=started["job_id"]
 assert data(call("rea_video_start",{"file":"demo space.mp4"}))["reused"]
 for _ in range(120):
  s=data(call("rea_video_status",{"job_id":jid}))
  if s["state"]!="running":break
  time.sleep(1)
 print("status",s,flush=True)
 assert s["state"]=="complete",s
 report=data(call("rea_video_report",{"job_id":jid,"kind":"report"}))
 assert len(report["text"])>100
 frames=data(call("rea_video_frames",{"job_id":jid}))["frames"]
 print("report length",len(report["text"]),"frames",frames,flush=True)
 assert frames
 image=call("rea_video_frame",{"job_id":jid,"frame":frames[0]})
 assert image["content"][0]["type"]=="image"
 assert call("rea_video_frame",{"job_id":jid,"frame":"../../secret.jpg"}).get("isError")
 print("PASS synthetic end-to-end no screen, no network VLM; results:",root,flush=True)
finally:
 p.stdin.close()
 try:p.wait(timeout=5)
 except subprocess.TimeoutExpired:p.kill()
