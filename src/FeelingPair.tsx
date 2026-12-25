import { useState, type RefObject } from "react";

const feelings = ["轻松", "开心", "疲惫", "失落", "生气", "说不清", "平静", "紧张"];
type PairKind = "change" | "mixed";

export function FeelingPair({ box, onDraft }: { box: RefObject<HTMLDetailsElement | null>; onDraft: (text: string) => void }) {
  const [kind, setKind] = useState<PairKind>("change");
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const change = kind === "change";
  const ready = first && second && (change || first !== second);
  const draft = ready ? change ? `画之前我${first}，画完后我${second}。` : `我既${first}又${second}。` : "";
  return (
    <details className="feeling-pair" ref={box}>
      <summary>画完，心情有变化吗？</summary>
      <div className="pair-tabs" role="group" aria-label="感受的关系">
        {([['change', '画前和画后'], ['mixed', '两种感受并存']] as const).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={kind === key} onClick={() => setKind(key)}>{label}</button>
        ))}
      </div>
      <div className="pair-selects">
        {([ [change ? '画之前' : '一种感受', first, setFirst], [change ? '画完后' : '另一种感受', second, setSecond] ] as const).map(([label, value, update]) => (
          <label key={label}>{label}<select value={value} onChange={(event) => update(event.target.value)}>
            <option value="">选一个</option>
            {feelings.map((word) => <option key={word} value={word}>{word}</option>)}
          </select></label>
        ))}
      </div>
      <small role="status">{draft || (!change && first && first === second ? '两种感受需要分别选择。' : '可以没有变化，也可以说不清。')}</small>
      <button className="pair-insert" type="button" disabled={!draft} onClick={() => onDraft(draft)}>放入草稿，先不发送</button>
    </details>
  );
}
