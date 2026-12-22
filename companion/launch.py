import os,subprocess,sys,time,json,urllib.request,webbrowser
from pathlib import Path
base=Path(__file__).resolve().parents[1]
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def check(url,kind):
 try:
  with opener.open(url,timeout=3) as r:
   data=r.read()
   if kind=='web':return '涂个乐' in data.decode('utf-8')
   info=json.loads(data);return info.get('ready') and info.get('version')==33
 except Exception:return False
def ai_state(url):
 try:
  with opener.open(url,timeout=3) as r:return json.load(r)
 except Exception:return None

def main():
 web='http://localhost:5173/'
 ai='http://127.0.0.1:17863/health'
 tasks=[(web,'web',['cmd.exe','/d','/c',r'node_modules\.bin\cf.cmd dev']),(ai,'ai',[sys.executable,'-X','utf8','companion/server.py'])]
 for url,kind,cmd in tasks:
  if check(url,kind):continue
  state=ai_state(url) if kind=='ai' else None
  child=None
  if state is not None:
   # If our existing service is recovering, wait for it instead of racing its supervisor.
   if not state.get('recovering') or state.get('version')!=33:
    child=subprocess.Popen(['powershell.exe','-NoProfile','-File',str(base/'companion'/'restart.ps1')],cwd=base,creationflags=subprocess.CREATE_NO_WINDOW)
  else:
   with open(base/'companion'/(kind+'-startup.log'),'ab') as log:
    child=subprocess.Popen(cmd,cwd=base,creationflags=subprocess.CREATE_NO_WINDOW,stdout=log,stderr=log)
  for _ in range(100):
   time.sleep(1)
   if check(url,kind):break
   if child and child.poll() not in (None,0):raise SystemExit(kind+' 启动失败，请查看 companion 目录下的启动日志。')
  else:raise SystemExit(kind+' 未就绪，请检查端口和可用显存。')
 print('涂个乐和本机 AI 均已就绪。')
 if '--check' not in sys.argv:webbrowser.open(web+'?variant=single')
if __name__=='__main__':main()
