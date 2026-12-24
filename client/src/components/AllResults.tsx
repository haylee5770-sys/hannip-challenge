// 모두의 결과 (2026-12-23 해이): 시상식 아래, 모든 크루의 노력을 한눈에. 순서는 인증 많은 순, 체중은 변화만
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";
import { popEachSound, popLastSound, popManySound, popSound } from "@/lib/popSound";

export type ResultRow = { userId: number; name: string; wake: number; meal: number; smoothie: number; water: number; exercise: number; itge: number; total: number; finalWeigh?: boolean; weight: number | null; best: string[] };
export type Board = { key: string; icon: string; title: string; line?: string; top: Array<{ userId: number; name: string; rank: number; text: string }> };
const ITEMS = [["itge", "이게돼"], ["wake", "기상"], ["meal", "식단"], ["smoothie", "스무디"], ["water", "물"], ["exercise", "운동"]] as const;
const kg = (v: number | null) => (v == null ? "–" : v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`);

/** 부문 한 칸: 같은 기록이면 한 줄에 같이 */
function BoardCard({ b, myId }: { b: Board; myId?: number }) {
  const mine = b.top.some(t => t.userId === myId);
  return (
    <div className={cn("rounded-2xl border p-3", b.line && "col-span-2", mine ? "border-primary bg-primary/15" : "border-white/10 bg-white/[0.06]")}>
      <div className="mb-2 text-sm font-bold text-primary whitespace-nowrap">{b.icon} {b.title}</div>
      <div className="space-y-1.5">
        {[1, 2, 3].map(n => {
          const g = b.top.filter(t => t.rank === n);
          if (!g.length) return null;
          return (
            <div key={n} className={cn("flex items-start gap-1.5 leading-snug", n === 1 ? "text-base font-black" : "text-[13px] text-foreground/80")}>
              <span className="shrink-0">{["🥇", "🥈", "🥉"][n - 1]}</span>
              <span className="min-w-0 flex-1 break-keep">{g.map(t => t.name).join(", ")}</span>
              <span className={cn("shrink-0 tabular-nums whitespace-nowrap", n === 1 ? "text-[13px] leading-6 text-primary" : "text-xs leading-5 text-muted-foreground")}>{g[0].text}</span>
            </div>
          );
        })}
      </div>
      {b.line && <p className="mt-1.5 text-[13px] leading-relaxed break-keep [text-wrap:balance]">{b.line}</p>}
    </div>
  );
}

/** 마음이 담긴 상: 1등만, 한마디와 함께 */
function FunCard({ b, myId }: { b: Board; myId?: number }) {
  const mine = b.top.some(t => t.userId === myId), all = b.key === "together";
  return (
    <div className={cn("rounded-2xl border px-4 py-3.5 text-center", mine ? "border-primary bg-primary/15" : "border-white/10 bg-white/[0.06]")}>
      <div className="text-sm font-bold text-primary">{b.icon} {b.title}</div>
      <div className={cn("mt-1 font-black break-keep [text-wrap:balance]", all ? "text-sm leading-relaxed" : "text-lg leading-snug")}>{all ? b.top.map(t => t.name).sort((x, y) => x.localeCompare(y, "ko")).join(" · ") : b.top.map(t => t.name).join(", ")}</div>
      {!all && <div className="text-xs font-bold text-primary/90">{b.top[0].text}</div>}
      <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/80 break-keep">{b.line}</p>
      {WHY[b.key] && <p className="mt-1 text-[13px] font-bold leading-snug break-keep [text-wrap:balance]">{WHY[b.key]}</p>}
    </div>
  );
}

// 무엇을 보고 뽑았는지 한 줄 (2026-12-24 해이: 감성 한마디 다음 줄에는 구체적인 기준이 꼭 있어야 한다). 뽑는 계산은 server/ranks.ts · rounds.ts
const WHY: Record<string, string> = {
  itge: "이게돼 한 줄을 가장 많이 쓴 크루예요", total: "기상·식단·스무디·물·운동 인증에 최종 체중 1회까지, 모두 합쳐 가장 많이 한 크루예요", streak: "하루도 안 빠지고 가장 오래 이어서 기록한 크루예요",
  days: "기록을 남긴 날이 가장 많은 크루예요", sprint: "마지막 일주일 동안 인증을 가장 많이 한 크루예요", bestDay: "하루에 인증을 가장 많이 한 크루예요",
  wake: "기상 인증을 가장 많이 한 크루예요", early: "평균 일어난 시각이 가장 이른 크루예요", sleep: "평균 잠잔 시간이 가장 긴 크루예요",
  meal: "식단 인증을 가장 많이 한 크루예요", smoothie: "스무디 인증을 가장 많이 한 크루예요", water: "물 인증을 가장 많이 한 크루예요", waterMl: "마신 물의 양을 모두 더해 가장 많은 크루예요",
  exercise: "운동 인증을 가장 많이 한 크루예요", exerciseMin: "운동한 시간을 모두 더해 가장 긴 크루예요", weight: "시즌 처음보다 체중이 가장 많이 줄어든 크루예요",
  dawn: "새벽 4시~7시에 물 인증을 가장 많이 한 크루예요", night: "밤 10시 넘어서 식단·물·운동 인증을 가장 많이 한 크루예요",
  comeback: "3일 넘게 쉬었다가 돌아와서 가장 여러 날 기록한 크루예요", growth: "첫 주보다 마지막 주에 인증이 가장 많이 늘어난 크루예요",
  monday: "월요일에 인증을 가장 많이 한 크루예요", weekend: "토요일·일요일에 인증을 가장 많이 한 크루예요",
  allround: "기상·먹기·물·운동 네 가지를 하루에 다 한 날이 가장 많은 크루예요", threeDays: "3일 연속 기록을 가장 여러 번 해낸 크루예요",
  firstLast: "시즌 첫날과 마지막 날에 모두 기록한 크루예요", quiet: "다른 1등은 없지만, 그중 가장 여러 날 기록한 크루예요", together: "이번 시즌에 함께한 모든 크루가 받는 상이에요",
};
/** 함께라서 고마운 상 (2026-12-24 해이): 누르면 화면 가득 모든 크루 이름이 한 명씩 통통통 나오고, 이어서 마무리 인사. 넘기지 않아도 한 화면에 다 보인다 */
const NAME_GAP = 90, NAME_DELAY = 350;
function Finale({ names, onClose, onRanks }: { names: string[]; onClose: () => void; onRanks: () => void }) {
  const after = NAME_DELAY + names.length * NAME_GAP + 250;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="함께라서 고마운 상" className="fixed inset-0 z-[60] overflow-y-auto bg-background text-foreground">
      <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center gap-4 px-4 py-4 text-center">
        <div className="bb-in text-base font-black text-primary">💚 함께라서 고마운 상</div>
        <div className="flex flex-wrap justify-center gap-1.5">
          {names.map((n, i) => <span key={n + i} className="bb-name rounded-full border border-primary/60 bg-primary/15 px-2.5 py-1 text-[13px] font-bold leading-tight" style={{ animationDelay: `${NAME_DELAY + i * NAME_GAP}ms` }}>{n}</span>)}
        </div>
        <div className="bb-msg space-y-2.5 break-keep" style={{ animationDelay: `${after}ms` }}>
          <p className="text-xl font-black leading-snug">26년 파이널 시즌<br />열심히 해 주셔서<br /><span className="text-primary">정말 감사합니다</span></p>
          <p className="text-base font-bold leading-snug">우리 27년에는<br />정말 달라진 삶을 한번 살아 봐요</p>
          <p className="text-sm leading-relaxed text-foreground/85">가족들과 올해 마무리 잘 하시고<br />1월에 새 시즌에서 만나요 💚</p>
        </div>
        <div className="bb-msg flex w-full gap-2" style={{ animationDelay: `${after + 500}ms` }}>
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-2xl border border-white/15 text-sm font-bold">닫기</button>
          <button type="button" onClick={onRanks} className="glass-btn h-11 flex-[2] rounded-2xl text-sm font-black">모두의 순위표 보기</button>
        </div>
      </div>
    </div>, document.body);
}

const HUES = [82, 268, 190, 330, 45, 150, 220, 12];
/** 버블 시상식 (2026-12-23 해이): 상 이름만 동동 떠다니다가, 누르면 톡 터지며 1등이 나온다. 다 터뜨리면 정돈된 순위표로 */
function Bubbles({ list, last, onDone }: { list: Board[]; last?: Board; onDone: () => void }) {
  const [popped, setPopped] = useState<string[]>([]);
  const [now, setNow] = useState<Board | null>(null);
  const [finale, setFinale] = useState(false);
  const rest = list.filter(b => !popped.includes(b.key)).length;
  // 버블 자리를 벗어나면 가운데 동그라미는 숨긴다
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(true);
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => setNear(e.isIntersecting));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const pop = (b: Board) => { if (b === last) { popLastSound(); popEachSound(b.top.length, NAME_GAP, NAME_DELAY); setNow(null); setFinale(true); } else { popSound(); setNow(b); } setPopped(p => (p.includes(b.key) ? p : [...p, b.key])); navigator.vibrate?.(15); };
  const names = (b: Board) => (b.key === "together" ? "우리 모두" : b.top.filter(t => t.rank === 1).map(t => t.name).join(", "));
  const lastOpen = last && popped.includes(last.key);
  return (
    <div ref={box} className="space-y-3">
      <style>{`
        @keyframes bbFloat{0%,100%{transform:translate(0,0)}25%{transform:translate(var(--dx),-7px)}50%{transform:translate(0,-12px)}75%{transform:translate(calc(var(--dx) * -1),-5px)}}
        @keyframes bbPop{0%{transform:scale(1);opacity:1}45%{transform:scale(1.28);opacity:.7}100%{transform:scale(1.6);opacity:0}}
        @keyframes bbDrop{0%{transform:rotate(var(--r)) translateY(-30px) scale(1);opacity:1}100%{transform:rotate(var(--r)) translateY(-64px) scale(.2);opacity:0}}
        @keyframes bbIn{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.06)}100%{transform:scale(1);opacity:1}}
        /* 진짜 비눗방울: 선 없이, 가운데는 비치고 가장자리로 갈수록 무지갯빛 막이 번진다 */
        .bb{isolation:isolate;background:radial-gradient(circle at 50% 50%,transparent 52%,rgba(255,255,255,.05) 74%,rgba(255,255,255,.16) 100%);box-shadow:inset 0 0 22px rgba(255,255,255,.13),inset -5px -9px 24px hsl(var(--h) 90% 72% / .2),0 10px 26px rgba(0,0,0,.16)}
        .bb::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:50%;background:conic-gradient(from calc(var(--h) * 1deg),#ff9fd6,#ffd9a0,#d8ffb0,#9ff5ff,#a9b4ff,#e9a8ff,#ff9fd6);-webkit-mask:radial-gradient(circle,transparent 50%,rgba(0,0,0,.12) 60%,rgba(0,0,0,.5) 68%,rgba(0,0,0,.28) 71%);mask:radial-gradient(circle,transparent 50%,rgba(0,0,0,.12) 60%,rgba(0,0,0,.5) 68%,rgba(0,0,0,.28) 71%);filter:blur(1.2px)}
        .bb::after{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(ellipse 20% 9% at 29% 17%,rgba(255,255,255,.95),rgba(255,255,255,.35) 55%,transparent 100%),radial-gradient(circle 3px at 17% 31%,rgba(255,255,255,.85),transparent 100%),radial-gradient(ellipse 24% 7% at 68% 90%,rgba(255,255,255,.42),transparent 100%);transform:rotate(-14deg);pointer-events:none}
        @keyframes bbName{0%{transform:translateY(18px) scale(.3);opacity:0}60%{transform:translateY(-5px) scale(1.14);opacity:1}100%{transform:none;opacity:1}}
        @keyframes bbMsg{0%{transform:translateY(14px);opacity:0}100%{transform:none;opacity:1}}
        .bb-name{animation:bbName .42s ease-out both}.bb-msg{animation:bbMsg .6s ease-out both}
        .bb-f{animation:bbFloat var(--t) ease-in-out var(--d) infinite}
        .bb-pop{animation:bbPop .32s ease-out forwards}.bb-dot{animation:bbDrop .45s ease-out forwards}.bb-in{animation:bbIn .35s ease-out both}
        @media (prefers-reduced-motion:reduce){.bb-f{animation:none}}
      `}</style>
      <p className="text-center text-sm text-muted-foreground break-keep">버블을 톡 눌러 보세요. 1등이 숨어 있어요{rest > 0 && <> · <b className="text-primary">{rest}개</b> 남음</>}</p>
      {/* 2026-12-24 해이: 설명은 화면 가운데 동그라미에. 위아래로 넘겨도 그대로 보이고, 누르면 닫힌다 */}
      {now && near && createPortal(
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center" aria-live="polite">
          <button key={now.key} type="button" onClick={() => setNow(null)} aria-label="설명 닫기"
            className="bb-in pointer-events-auto flex h-[310px] w-[310px] flex-col items-center justify-center gap-1 rounded-full border-2 border-primary bg-card px-8 text-center text-foreground shadow-2xl [text-wrap:balance]">
            <span className="text-3xl leading-none">{now.icon}</span>
            <span className="text-sm font-bold text-primary break-keep">{now.title}</span>
            <span className={cn("font-black leading-snug break-keep", names(now).length > 24 ? "text-[13px]" : names(now).length > 9 ? "text-lg" : "text-2xl")}>🥇 {names(now)}</span>
            {now.key !== "together" && <span className="text-sm font-bold text-primary">{now.top[0].text}</span>}
            {now.line && <span className={cn("leading-snug break-keep", WHY[now.key] ? "text-xs text-foreground/75" : "text-[13px] font-bold")}>{now.line}</span>}
            {WHY[now.key] && <span className="text-[13px] font-bold leading-snug break-keep">{WHY[now.key]}</span>}
            <span className="mt-1 text-[11px] text-muted-foreground">{rest > 0 ? `${rest}개 남음 · 누르면 닫혀요` : last && !lastOpen ? "누르면 마지막 버블이 나와요" : "누르면 닫혀요"}</span>
          </button>
        </div>, document.body)}
      {finale && last && <Finale names={last.top.map(t => t.name).sort((a, b) => a.localeCompare(b, "ko"))} onClose={() => setFinale(false)} onRanks={() => { setFinale(false); onDone(); }} />}
      {last && rest === 0 && !lastOpen && !now && near && createPortal(
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
          <button type="button" onClick={() => pop(last)} className="bb-in pointer-events-auto flex h-[240px] w-[240px] flex-col items-center justify-center gap-2 rounded-full border-2 border-primary bg-card px-8 text-center text-foreground shadow-2xl">
            <span className="text-5xl">{last.icon}</span><span className="text-lg font-black break-keep">{last.title}</span><span className="text-xs font-bold text-primary">마지막 버블이에요. 톡!</span>
          </button>
        </div>, document.body)}
      <div className="grid grid-cols-3 gap-x-2 gap-y-3 py-2">
        {list.map((b, i) => {
          const open = popped.includes(b.key);
          return (
            <div key={b.key} className={cn("relative flex justify-center", i % 3 === 1 && "translate-y-4")}>
              <button type="button" onClick={() => pop(b)} aria-label={open ? `${b.title} 1등 ${names(b)}` : `${b.title} 버블 터뜨리기`}
                className={cn("relative h-[104px] w-[104px] rounded-full", !open && "bb-f")}
                style={{ "--h": HUES[i % HUES.length], "--s": [1, 0.9, 1.06, 0.94, 1.08, 0.97, 1.03][i % 7], "--dx": `${(i % 2 ? -1 : 1) * (3 + (i % 3) * 2)}px`, "--t": `${3.6 + (i % 5) * 0.55}s`, "--d": `${-(i % 7) * 0.6}s` } as React.CSSProperties}>
                <span className="absolute inset-0" style={{ transform: "scale(var(--s))" }}><span className={cn("bb absolute inset-0 rounded-full", open && "bb-pop")} /></span>
                {open && [0, 60, 120, 180, 240, 300].map(r => <i key={r} className="bb-dot absolute left-1/2 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-full bg-primary" style={{ "--r": `${r}deg` } as React.CSSProperties} />)}
                {open ? (
                  <span className="bb-in absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-1">
                    <span className="text-[11px] leading-tight text-muted-foreground break-keep">{b.icon} {b.title}</span>
                    <span className="line-clamp-2 text-[15px] font-black leading-tight text-primary break-keep">{names(b)}</span>
                  </span>
                ) : (
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-3">
                    <span className="text-2xl leading-none">{b.icon}</span>
                    <span className="text-[13px] font-bold leading-tight break-keep">{b.title}</span>
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>
      {(rest > 0 || (last && !lastOpen)) && (
        <button type="button" onClick={() => { popManySound(rest + (last && !lastOpen ? 1 : 0)); onDone(); }} className="mx-auto block min-h-10 px-4 pt-3 text-xs text-muted-foreground underline underline-offset-4">한 번에 다 터뜨리기</button>
      )}
      {/* 마지막 버블은 숨기지 않고 늘 맨 밑에 (2026-12-24 해이). 다 터뜨리면 화면 가운데에도 한 번 더 떠오른다 */}
      {last && (
        <div className="flex flex-col items-center gap-1 pt-6">
          <button type="button" onClick={() => pop(last)} aria-label={`${last.title} 버블 터뜨리기`} className="bb bb-f relative flex h-40 w-40 flex-col items-center justify-center gap-1 rounded-full" style={{ "--h": 82, "--dx": "5px", "--t": "4s", "--d": "0s" } as React.CSSProperties}>
            <span className="text-4xl">{last.icon}</span><span className="px-4 text-base font-black leading-tight break-keep">{last.title}</span>
          </button>
          <p className="text-xs text-muted-foreground">마지막에 톡! 눌러 주세요</p>
        </div>
      )}
      {rest === 0 && (!last || lastOpen) && <button type="button" onClick={onDone} className="bb-in glass-btn h-12 w-full rounded-2xl text-base font-black">모두의 순위표 보기</button>}
    </div>
  );
}

export function ResultList({ rows, boards, fun, seasonId, myId, preview, archive }: { archive?: boolean; rows: ResultRow[]; boards: Board[]; fun: Board[]; seasonId?: number; myId?: number; preview?: boolean }) {
  const sum = rows.reduce((a, r) => ({ total: a.total + r.total, itge: a.itge + r.itge }), { total: 0, itge: 0 });
  // 2026-12-24 해이: 새로고침하면 버블이 사라져 보여서, 봤다고 기억하지 않고 들어올 때마다 버블부터 보여 준다
  const [done, setDone] = useState(!!archive); // 역대 수상자에서 열면 버블 없이 다 터뜨린 뒤 화면부터
  const finish = (v: boolean) => { setDone(v); document.getElementById("all-results")?.scrollIntoView({ behavior: "smooth" }); };
  const last = fun.find(f => f.key === "together"), hearts = fun.filter(f => f !== last);
  // 숫자 상과 마음이 담긴 상을 번갈아 띄운다
  const mixed = boards.flatMap((b, i) => (hearts[i] ? [b, hearts[i]] : [b])).concat(hearts.slice(boards.length));
  return (
    <section id="all-results" className="pt-8 space-y-3">
      <div className="text-center">
        <h2 className="text-2xl font-black">💜 모두의 결과</h2>
        <p className="mt-1 text-sm text-muted-foreground break-keep">우리 {rows.length}명이 함께 쌓은 기록이에요</p>
        {preview && <p className="mt-1 text-[11px] text-primary">방장 미리보기 · 크루에게는 아직 안 보여요</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {([["모두의 인증", sum.total, "회"], ["모두의 이게돼", sum.itge, "개"]] as const).map(([l, n, u]) => (
          <div key={l} className="rounded-2xl border border-primary/40 bg-primary/10 py-3 text-center">
            <div className="text-xs text-primary font-semibold">{l}</div>
            <div className="text-2xl font-black tabular-nums">{n.toLocaleString()}<span className="text-sm font-bold">{u}</span></div>
          </div>
        ))}
      </div>
      <h3 className="pt-5 text-center text-xl font-black">🏅 부문별 순위</h3>
      {!done ? <Bubbles list={mixed} last={last} onDone={() => finish(true)} /> : <>
      <p className="text-center text-xs text-muted-foreground break-keep">나는 어디에 있을까요?</p>
      <div className="grid grid-cols-2 gap-2">{boards.map(b => <BoardCard key={b.key} b={b} myId={myId} />)}</div>
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground break-keep">막판 스퍼트는 마지막 일주일 인증이에요.<br />일찍 일어난·푹 잔은 5일 넘게 기록한 크루의 평균이에요.</p>
      {fun.length > 0 && <h3 className="pt-5 text-center text-xl font-black">💌 마음이 담긴 상</h3>}
      {hearts.concat(last ?? []).map(b => <FunCard key={b.key} b={b} myId={myId} />)}
      {!archive && <button type="button" onClick={() => finish(false)} className="mx-auto block min-h-10 px-4 text-xs text-muted-foreground underline underline-offset-4">🫧 버블 다시 터뜨리기</button>}
      <h3 className="pt-5 text-center text-xl font-black">크루별 기록</h3>
      {rows.map(r => (
        <div key={r.userId} className={cn("rounded-2xl border px-3 py-3", r.userId === myId ? "border-primary bg-primary/15" : "border-white/10 bg-white/[0.06]")}>
          <div className="flex items-baseline justify-between gap-3 px-1">
            <span className="min-w-0 truncate text-base font-bold">{r.name}{r.userId === myId && <span className="ml-1.5 text-xs font-semibold text-primary">나</span>}</span>
            <span className="shrink-0 text-xs text-muted-foreground">인증 <b className="text-lg text-primary tabular-nums">{r.total}</b>회</span>
          </div>
          {r.best.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1 px-1">
              {r.best.map(t => <span key={t} className="rounded-full bg-primary/20 px-2 py-0.5 text-[11px] font-bold text-primary whitespace-nowrap">{t}</span>)}
            </div>
          )}
          <div className="mt-2.5 grid grid-cols-7 text-center">
            {ITEMS.map(([k, l]) => (
              <div key={k}>
                <div className={cn("text-[15px] font-bold tabular-nums", !r[k] && "text-muted-foreground/50")}>{r[k]}</div>
                <div className="text-[11px] text-muted-foreground whitespace-nowrap">{l}</div>
              </div>
            ))}
            <div>
              <div className={cn("text-[15px] font-bold tabular-nums", r.weight == null ? "text-muted-foreground/50" : "text-primary")}>{kg(r.weight)}</div>
              <div className="text-[11px] text-muted-foreground whitespace-nowrap">체중kg</div>
            </div>
          </div>
        </div>
      ))}
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground break-keep">인증 횟수에는 최종 체중 1회가 들어 있어요.<br />체중은 첫날과 마지막 날의 차이예요.<br />–는 아직 한 번만 잰 크루예요.</p>
      </>}
    </section>
  );
}

export default function AllResults({ seasonId }: { seasonId?: number }) {
  const { user } = useAuth();
  const q = trpc.rounds.allResults.useQuery(seasonId ? { seasonId } : undefined);
  // 2026-12-24: 불러오는 동안·실패했을 때 텅 비어 보여서 "버블이 사라졌다"고 느꼈다 → 항상 뭔가 보이게
  if (!q.data) return (
    <section className="pt-8">
      <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] px-4 text-center">
        <div className={cn("text-5xl", !q.isError && "animate-bounce")}>🫧</div>
        <p className="text-sm font-bold break-keep">{q.isError ? (seasonId ? "결과를 불러오지 못했어요" : "버블을 불러오지 못했어요") : seasonId ? "모두의 결과를 불러오고 있어요. 잠깐만요!" : "버블을 불고 있어요. 잠깐만요!"}</p>
        {q.isError && <button type="button" onClick={() => void q.refetch()} className="glass-btn rounded-full px-6 py-2.5 text-sm font-bold">다시 불러오기</button>}
      </div>
    </section>
  );
  if (!q.data.open || !q.data.rows.length) return null;
  return <ResultList rows={q.data.rows} boards={q.data.boards} fun={q.data.fun} seasonId={q.data.season?.id} myId={user?.id} preview={q.data.preview} archive={!!seasonId} />;
}
