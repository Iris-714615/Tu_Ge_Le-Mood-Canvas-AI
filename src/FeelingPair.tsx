import { useState, type RefObject } from "react";

const zhFeelings = ["轻松", "开心", "疲惫", "失落", "生气", "说不清", "平静", "紧张"];
type PairKind = "change" | "mixed";

export function FeelingPair({ box, onDraft, locale }: { locale: "zh" | "en"; box: RefObject<HTMLDetailsElement | null>; onDraft: (text: string) => void }) {
  const en = locale === "en";
  const feelings = en ? ["relieved", "happy", "tired", "disappointed", "angry", "unsure", "calm", "nervous"] : zhFeelings;
  const [kind, setKind] = useState<PairKind>("change");
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const change = kind === "change";
  const ready = first && second && (change || first !== second);
  const draft = ready ? en ? (change ? `I felt ${first} before drawing and ${second} afterwards.` : `I feel both ${first} and ${second}.`) : change ? `画之前我${first}，画完后我${second}。` : `我既${first}又${second}。` : "";
  return (
    <details className="feeling-pair" ref={box}>
      <summary>{en ? "Did your mood change as you drew?" : "画完，心情有变化吗？"}</summary>
      <fieldset className="pair-tabs" aria-label={en ? "How the feelings relate" : "感受的关系"}>
        {([['change', en ? 'Before and after' : '画前和画后'], ['mixed', en ? 'Both at once' : '两种感受并存']] as const).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={kind === key} onClick={() => setKind(key)}>{label}</button>
        ))}
      </fieldset>
      <div className="pair-selects">
        {([ [en ? (change ? 'Before' : 'One feeling') : change ? '画之前' : '一种感受', first, setFirst], [en ? (change ? 'After' : 'Another feeling') : change ? '画完后' : '另一种感受', second, setSecond] ] as const).map(([label, value, update]) => (
          <label key={label}>{label}<select value={value} onChange={(event) => update(event.target.value)}>
            <option value="">{en ? "Choose" : "选一个"}</option>
            {feelings.map((word) => <option key={word} value={word}>{word}</option>)}
          </select></label>
        ))}
      </div>
      <small role="status">{draft || (!change && first && first === second ? (en ? 'Choose two different feelings.' : '两种感受需要分别选择。') : (en ? 'It’s fine to feel the same or be unsure.' : '可以没有变化，也可以说不清。'))}</small>
      <button className="pair-insert" type="button" disabled={!draft} onClick={() => onDraft(draft)}>{en ? "Add to draft without sending" : "放入草稿，先不发送"}</button>
    </details>
  );
}
