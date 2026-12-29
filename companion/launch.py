import os,subprocess,sys,time,json,urllib.request,webbrowser
from pathlib import Path
from runtime_version import HEALTH_VERSION
base=Path(__file__).resolve().parents[1]
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def check(url,kind):
 try:
  with opener.open(url,timeout=3) as r:
   data=r.read()
   if kind=='web':return '涂个乐' in data.decode('utf-8')
   info=json.loads(data);return info.get('version')==HEALTH_VERSION
 except Exception:return False
def ai_state(url):
 try:
  with opener.open(url,timeout=3) as r:return json.load(r)
 except Exception:return None


def missing_ai_assets():
 root=Path(__file__).resolve().parents[2]
 required={
  '视觉模型':root/'本地视觉模型'/'Qwen3VL-8B-Instruct-Q4_K_M.gguf',
  '视觉投影文件':root/'本地视觉模型'/'mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf',
  '本地推理程序':Path(os.getenv('TUGELE_LLAMA',str(Path.home()/'Documents/ChatGPT/sub-agent/gpu/llama-server.exe'))),
 }
 return [label for label,path in required.items() if not path.is_file()]


def ai_startup_message(missing):
 if not missing:return ''
 return '本机 AI 未启动，网页仍可使用。请补齐：'+'、'.join(missing)+'。画作和故事仍会保留。'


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
   if not state.get('recovering') or state.get('version')!=HEALTH_VERSION:
    child=subprocess.Popen(['powershell.exe','-NoProfile','-File',str(base/'companion'/'restart.ps1')],cwd=base,creationflags=subprocess.CREATE_NO_WINDOW)
  else:
   with open(base/'companion'/(kind+'-startup.log'),'ab') as log:
    child=subprocess.Popen(cmd,cwd=base,creationflags=subprocess.CREATE_NO_WINDOW,stdout=log,stderr=log)
  for _ in range(100):
   time.sleep(1)
   if check(url,kind):break
   if child and child.poll() not in (None,0):raise SystemExit(kind+' 启动失败，请查看 companion 目录下的启动日志。')
  else:raise SystemExit(kind+' 未就绪，请检查端口和可用显存。')
 state=ai_state(ai)
 if state and state.get('missing'):
  print(ai_startup_message(state['missing']))
 else:
  print('涂个乐和本机 AI 均已就绪。')
 if '--check' not in sys.argv:webbrowser.open(web+'?variant=single')
if __name__=='__main__':main()
