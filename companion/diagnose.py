import asyncio,sys,json
from pathlib import Path
import server
async def main():
 async with server.lifetime(server.app):
  rows=[json.loads(s) for s in Path('../试用验证/v4/pass1.jsonl').read_text(encoding='utf8').splitlines()]
  async def inspect(*args):
   result=await server.generate(*args)
   print(result,flush=True)
   return result
  for row in rows:
   if row['id'] not in sys.argv[1]:continue
   q=server.Read(image='example',mode=row['mode'],story=row['story'],correction=row['id']=='g')
   print('case',row['id'],flush=True)
   result=await server.compose(q,{'seen':row['seen'],'shift':row['shift']},inspect,server.screen,server.modes)
   print('result',result,flush=True)
asyncio.run(main())
