"""Non-destructive readiness check for local launch and external deployment."""
import os,sys

def check(env=None):
    env=env or os.environ
    required=["DEMO_ACCESS_CODE","SESSION_SECRET"]
    return {"ready":all(bool(env.get(k)) for k in required),"missing":[k for k in required if not env.get(k)],"modelVerified":False,"note":"真实视觉模型和外部密钥必须单独提供，检查不会伪造它们"}

if __name__=="__main__": print(check())
