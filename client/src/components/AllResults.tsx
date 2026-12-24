// 모두의 결과 (2026-12-23 해이): 시상식 아래, 모든 크루의 노력을 한눈에. 순서는 인증 많은 순, 체중은 변화만
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";
import { popLastSound, popManySound, popSound } from "@/lib/popSound";

export type ResultRow = { userId: number; name: string; wake: number; meal: number; smoothie: number; water: number; exercise: number; itge: number; total: number; weight: number | null; best: string[] };
export type Board = { key: string; icon: string; title: string; line?: string; top: Array<{ userId: number; name: string; rank: number; text: string }> };
const ITEMS = [["itge", "이게돼"], ["wake", "기상"], ["meal", "식단"], ["smoothie", "스무디"], ["water", "물"], ["exercise", "운동"]] as const;
const kg = (v: number | null) => (v == null ? "–" : v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`);

/** 부문 한 칸: 같은 기록이면 한 줄에 같이 */
function BoardCard({ b, myId }: { b: Board; myId?: number }) {
  const mine = b.top.some(t => t.userId === myId);
  return (
    <div className={cn("rounded-2xl border p-3", mine ? "border-primary bg-primary/15" : "border-white/10 bg-white/[0.06]")}>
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
    </div>
  );
}

/** 마음이 담긴 상: 1등만, 한마디와 함께 */
function FunCard({ b, myId }: { b: Board; myId?: number }) {
  const mine = b.top.some(t => t.userId === myId), all = b.key === "together";
  return (
    <div className={cn("rounded-2xl border px-4 py-3.5 text-center", mine ? "border-primary bg-primary/15" : "border-white/10 bg-white/[0.06]")}>
      <div className="text-sm font-bold text-primary">{b.icon} {b.title}</div>
      <div className="mt-1 text-lg font-black leading-snug break-keep">{all ? "우리 모두" : b.top.map(t => t.name).join(", ")}</div>
      {!all && <div className="text-xs font-bold text-primary/90">{b.top[0].text}</div>}
      <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/80 break-keep">{b.line}</p>
    </div>
  );
}

const HUES = [82, 268, 190, 330, 45, 150, 220, 12];
/** 버블 시상식 (2026-12-23 해이): 상 이름만 동동 떠다니다가, 누르면 톡 터지며 1등이 나온다. 다 터뜨리면 정돈된 순위표로 */
function Bubbles({ list, last, onDone }: { list: Board[]; last?: Board; onDone: () => void }) {
  const [popped, setPopped] = useState<string[]>([]);
  const [now, setNow] = useState<Board | null>(null);
  const rest = list.filter(b => !popped.includes(b.key)).length;
  const pop = (b: Board) => { b === last ? popLastSound() : popSound(); setNow(b); setPopped(p => (p.includes(b.key) ? p : [...p, b.key])); navigator.vibrate?.(15); };
  const names = (b: Board) => (b.key === "together" ? "우리 모두" : b.top.filter(t => t.rank === 1).map(t => t.name).join(", "));
  const lastOpen = last && popped.includes(last.key);
  return (
    <div className="space-y-3">
      <style>{`
        @keyframes bbFloat{0%,100%{transform:translate(0,0)}25%{transform:translate(var(--dx),-7px)}50%{transform:translate(0,-12px)}75%{transform:translate(calc(var(--dx) * -1),-5px)}}
        @keyframes bbPop{0%{transform:scale(1);opacity:1}45%{transform:scale(1.28);opacity:.7}100%{transform:scale(1.6);opacity:0}}
        @keyframes bbDrop{0%{transform:rotate(var(--r)) translateY(-30px) scale(1);opacity:1}100%{transform:rotate(var(--r)) translateY(-64px) scale(.2);opacity:0}}
        @keyframes bbIn{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.06)}100%{transform:scale(1);opacity:1}}
        /* 진짜 비눗방울: 선 없이, 가운데는 비치고 가장자리로 갈수록 무지갯빛 막이 번진다 */
        .bb{isolation:isolate;background:radial-gradient(circle at 50% 50%,transparent 52%,rgba(255,255,255,.05) 74%,rgba(255,255,255,.16) 100%);box-shadow:inset 0 0 22px rgba(255,255,255,.13),inset -5px -9px 24px hsl(var(--h) 90% 72% / .2),0 10px 26px rgba(0,0,0,.16)}
        .bb::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:50%;background:conic-gradient(from calc(var(--h) * 1deg),#ff9fd6,#ffd9a0,#d8ffb0,#9ff5ff,#a9b4ff,#e9a8ff,#ff9fd6);-webkit-mask:radial-gradient(circle,transparent 50%,rgba(0,0,0,.12) 60%,rgba(0,0,0,.5) 68%,rgba(0,0,0,.28) 71%);mask:radial-gradient(circle,transparent 50%,rgba(0,0,0,.12) 60%,rgba(0,0,0,.5) 68%,rgba(0,0,0,.28) 71%);filter:blur(1.2px)}
        .bb::after{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(ellipse 20% 9% at 29% 17%,rgba(255,255,255,.95),rgba(255,255,255,.35) 55%,transparent 100%),radial-gradient(circle 3px at 17% 31%,rgba(255,255,255,.85),transparent 100%),radial-gradient(ellipse 24% 7% at 68% 90%,rgba(255,255,255,.42),transparent 100%);transform:rotate(-14deg);pointer-events:none}
        .bb-f{animation:bbFloat var(--t) ease-in-out var(--d) infinite}
        .bb-pop{animation:bbPop .32s ease-out forwards}.bb-dot{animation:bbDrop .45s ease-out forwards}.bb-in{animation:bbIn .35s ease-out both}
        @media (prefers-reduced-motion:reduce){.bb-f{animation:none}}
      `}</style>
      <p className="text-center text-sm text-muted-foreground break-keep">버블을 톡 눌러 보세요. 1등이 숨어 있어요{rest > 0 && <> · <b className="text-primary">{rest}개</b> 남음</>}</p>
      <div className="sticky top-2 z-20 min-h-[104px] rounded-2xl border border-primary/50 bg-card/95 px-4 py-3 text-center shadow-xl" aria-live="polite">
        {now ? (
          <div key={now.key} className="bb-in">
            <div className="text-xs font-bold text-primary">{now.icon} {now.title}</div>
            <div className="text-xl font-black leading-snug break-keep">🥇 {names(now)}</div>
            <div className="text-xs leading-relaxed text-foreground/80 break-keep">{now.line ?? now.top[0].text}</div>
          </div>
        ) : <div className="pt-6 text-sm text-muted-foreground">두근두근, 첫 번째 1등은 누구일까요?</div>}
      </div>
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
      {rest === 0 && last && !lastOpen && (
        <div className="bb-in flex flex-col items-center gap-3 py-4">
          <p className="text-sm font-bold">마지막 버블이 하나 남았어요</p>
          <button type="button" onClick={() => pop(last)} className="bb bb-f relative flex h-44 w-44 flex-col items-center justify-center gap-1 rounded-full" style={{ "--h": 82, "--dx": "5px", "--t": "4s", "--d": "0s" } as React.CSSProperties}>
            <span className="text-5xl">{last.icon}</span><span className="text-base font-black break-keep">{last.title}</span>
          </button>
        </div>
      )}
      {rest === 0 && (!last || lastOpen) ? (
        <button type="button" onClick={onDone} className="bb-in glass-btn h-12 w-full rounded-2xl text-base font-black">모두의 순위표 보기</button>
      ) : (
        <button type="button" onClick={() => { popManySound(rest + (last && !lastOpen ? 1 : 0)); onDone(); }} className="mx-auto block min-h-10 px-4 pt-3 text-xs text-muted-foreground underline underline-offset-4">한 번에 다 터뜨리기</button>
      )}
    </div>
  );
}

export function ResultList({ rows, boards, fun, seasonId, myId, preview }: { rows: ResultRow[]; boards: Board[]; fun: Board[]; seasonId?: number; myId?: number; preview?: boolean }) {
  const sum = rows.reduce((a, r) => ({ total: a.total + r.total, itge: a.itge + r.itge }), { total: 0, itge: 0 });
  const seenKey = `hannip_bubbles_${seasonId ?? 0}`;
  const [done, setDone] = useState(() => { try { return localStorage.getItem(seenKey) === "1"; } catch { return false; } });
  const finish = (v: boolean) => { try { v ? localStorage.setItem(seenKey, "1") : localStorage.removeItem(seenKey); } catch {} setDone(v); document.getElementById("all-results")?.scrollIntoView({ behavior: "smooth" }); };
  const last = fun.find(f => f.key === "together"), hearts = fun.filter(f => f !== last);
  // 숫자 상과 마음이 담긴 상을 번갈아 띄운다
  const mixed = boards.flatMap((b, i) => (hearts[i] ? [b, hearts[i]] : [b])).concat(hearts.slice(boards.length));
  return (
    <section id="all-results" className="pt-8 space-y-3">
      <div className="text-center">
        <h2 className="text-2xl font-black">💜 모두의 결과</h2>
        <p className="mt-1 text-sm text-muted-foreground break-keep">우리 {rows.length}명이 함께 쌓은 기록이에요</p>
        {preview && <p className="mt-1 text-[11px] text-primary">방장 미리보기 · 크루에게는 결산 뒤에 보여요</p>}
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
      <button type="button" onClick={() => finish(false)} className="mx-auto block min-h-10 px-4 text-xs text-muted-foreground underline underline-offset-4">🫧 버블 다시 터뜨리기</button>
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
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground break-keep">체중은 첫날과 마지막 날의 차이예요.<br />–는 아직 한 번만 잰 크루예요.</p>
      </>}
    </section>
  );
}

export default function AllResults() {
  const { user } = useAuth();
  const q = trpc.rounds.allResults.useQuery();
  if (!q.data?.open || !q.data.rows.length) return null;
  return <ResultList rows={q.data.rows} boards={q.data.boards} fun={q.data.fun} seasonId={q.data.season?.id} myId={user?.id} preview={q.data.preview} />;
}
