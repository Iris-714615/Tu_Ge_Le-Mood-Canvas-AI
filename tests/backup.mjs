import { BackupPasswordError, readVolume, sealVolume, envelopeBytes } from "../src/protected-backup.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { backupVolumes, maxBytes } from "../src/backup.ts";
import { readFileSync } from "node:fs";
const version = JSON.parse(readFileSync("package.json","utf8")).version;

test("200 张边界，分卷后逐卷可读，顺序与私密内容不变", async () => {
  const cards = Array.from({length:401},(_,id) => ({id:id+1,title:"晴天 ☀", note:"手记", letter:"回信"}));
  const blobs = backupVolumes(cards,version,123);
  const parts = await Promise.all(blobs.map(async blob => JSON.parse(await blob.text())));
  assert.deepEqual(parts.map(part => part.cards.length),[200,200,1]);
  assert.ok(parts.every(p => p.appVersion === version && p.version === 2 && p.format === "tugele-archive" && p.exportedAt === 123));
  assert.deepEqual(parts.flatMap(part => part.cards),cards);
});

test("按 UTF-8 字节数分卷，文件不超过导入上限", () => {
  const title = "蓝".repeat(1024 * 1024);
  const blobs = backupVolumes(Array.from({length:11},(_,id) => ({id:id+1,title})), version);
  assert.equal(blobs.length,2);
  assert.ok(blobs.every(blob => blob.size <= maxBytes));
});

test("加密分卷可独立恢复，中文内容和边界大小一致", async () => {
  const plain = new Blob(['{"note":"给今天的自己留句话"}']);
  const pass = "测试专用的长口令-1234";
  const sealed = await sealVolume(plain,pass);
  assert.equal(sealed.size,plain.size + envelopeBytes);
  assert.equal(await readVolume(sealed,pass,plain.size),await plain.text());
  assert.equal(await readVolume(plain,"",plain.size),await plain.text());
  await assert.rejects(readVolume(sealed,pass,plain.size-1),RangeError);
  await assert.rejects(readVolume(plain,"",plain.size-1),RangeError);
  await assert.rejects(sealVolume(plain,"短密码"),BackupPasswordError);
  await assert.rejects(readVolume(sealed,"错误密码",plain.size),BackupPasswordError);
  await assert.rejects(readVolume(sealed.slice(0,-1),pass,plain.size),BackupPasswordError);
});
