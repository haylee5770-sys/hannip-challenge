// 시상식 (2026-11-20, 2026-11-22 개편) — 이게돼 챔피언 · 꾸준함 챔피언 · MVP(방장 선정). 슈퍼루틴 참여자만 대상
import { trpc } from "@/lib/trpc";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";
import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { toast } from "sonner";
import { shareAwardCard, shareToast } from "@/lib/shareCards";
import { PAST_AWARDS } from "@/lib/pastAwards";
import { ChevronDown } from "lucide-react";
import AllResults from "@/components/AllResults";

type W = { userId: number; name: string; count: number };
const md = (d?: string | null) => (d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : "");

/** 예전 페이지(역대 챌린지)에서도 쓰는 순위 상자 */
export function Podium({ title, sub, list, unit }: { title: string; sub: string; list: W[]; unit: string }) {
  return (
    <section className="rounded-2xl bg-card border border-border p-5">
      <div className="text-primary text-xs font-semibold">{sub}</div>
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <Ranks list={list} unit={unit} />
    </section>
  );
}

function Ranks({ list, unit, emptyText = "아직 기록이 없어요." }: { list: W[]; unit: string; emptyText?: string }) {
  if (!list.length) return emptyText ? <p className="text-xs text-muted-foreground">{emptyText}</p> : null;
  return (
    <div className="space-y-2">
      {list.map((w, i) => (
        <div key={w.userId + "-" + i} className={cn("flex items-center gap-3 rounded-xl px-3 py-2", i === 0 ? "bg-primary/15 border border-primary" : "bg-background/40")}>
          <span className="text-2xl w-8 text-center">{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
          <span className="font-semibold flex-1">{w.name}</span>
          {unit && <span className="tabular-nums text-primary font-bold">{w.count}{unit}</span>}
        </div>
      ))}
    </div>
  );
}

function AwardCard({ sub, title, gift, desc, winner, children }: { sub: string; title: string; gift?: string; desc: string; winner?: string | null; children?: React.ReactNode }) {
  // 2026-11-22 (해이): 왼쪽 = 설명 한 줄·상 이름·선물 / 오른쪽 = 발표 전엔 설명 글이 흐릿 + 큰 '?' (누르면 글이 또렷), 발표 후엔 받은 사람 이름
  const [reveal, setReveal] = useState(false);
  return (
    <section className="flex-1 rounded-3xl border border-primary/40 bg-primary/10 px-4 py-3.5 flex flex-col justify-center gap-2">
      <div className="grid grid-cols-2 gap-3 items-center">
        <div className="min-w-0 space-y-1">
          <div className="text-primary text-[11px] font-semibold leading-snug break-keep">{sub}</div>
          <h2 className="text-xl font-black leading-tight">{title}</h2>
          <div className="inline-block rounded-full bg-primary/20 px-2.5 py-0.5 text-[12px] font-bold">🎁 {gift || "선물 ?"}</div>
        </div>
        {winner ? (
          <div className="text-center">
            <div className="text-[11px] text-primary font-semibold">🏆 수상</div>
            <div className="text-2xl font-black break-keep">{winner}</div>
          </div>
        ) : (
          <button type="button" onClick={() => setReveal(v => !v)} className="relative min-h-[4.5rem] text-left">
            <p className={cn("text-[12px] leading-relaxed break-keep transition", reveal ? "text-muted-foreground" : "text-muted-foreground/70 blur-[3px] select-none")}>{desc}</p>
            {!reveal && <span className="absolute inset-0 flex items-center justify-center text-6xl font-black text-primary drop-shadow">?</span>}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** 앱에서 결산한 시즌 (2026-12-24 해이): 새 시즌이 시작되면 지난 시즌이 여기로 저절로 들어온다. [전체 확인] = 그때의 상 전부 */
function AppSeasons({ open, setOpen }: { open: string | null; setOpen: (v: string | null) => void }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const c = trpc.rounds.ceremony.useQuery();
  const h = trpc.rounds.history.useQuery();
  const top = c.data?.status === "final" ? c.data.season?.id : null; // 아직 위쪽 시상식에 떠 있는 시즌
  const list = (h.data ?? []).filter(s => s.startDate >= "2026-11-24" && (s.byItge.length || s.byTotal.length || s.mvp.length) && (s.id !== top || isAdmin));
  if (!c.data) return null;
  return <>{list.map(s => {
    const key = `app-${s.id}`, on = open === key;
    const awards = ([["이게돼 챔피언", s.byItge[0]], ["꾸준함 챔피언", s.byTotal[0]], ["MVP", s.mvp[0]]] as Array<[string, W | undefined]>).filter((x): x is [string, W] => !!x[1]);
    return (
      <div key={key} className="rounded-2xl border border-primary/40 bg-primary/10">
        <button type="button" onClick={() => setOpen(on ? null : key)} className="w-full flex items-center gap-3 px-4 py-3 text-left">
          <span className="flex-1 min-w-0">
            <b className="block text-primary text-base break-keep">{s.name}</b>
            <span className="block text-sm break-keep">{awards.map(([, w]) => w.name).join(", ")}</span>
            {s.id === top && <span className="block text-[11px] text-muted-foreground break-keep">방장 미리보기 · 새 시즌이 시작되면 크루에게 보여요</span>}
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", on && "rotate-180")} />
        </button>
        {on && (
          <div className="flex items-center gap-3 px-4 pb-4">
            <div className="flex-1 min-w-0 space-y-1.5">
              {awards.map(([label, w]) => (
                <div key={label} className="flex items-center gap-2 text-sm">
                  <span className="w-20 shrink-0 text-xs text-primary font-semibold">{label}</span>
                  <span className="font-semibold">{w.name}</span>
                </div>
              ))}
            </div>
            <SeasonAllLink id={s.id} />
          </div>
        )}
      </div>
    );
  })}</>;
}
/** 오른쪽 동그라미 [전체 확인]. 결과가 크루에게 아직 닫혀 있으면 나오지 않는다 */
function SeasonAllLink({ id }: { id: number }) {
  const q = trpc.rounds.allResults.useQuery({ seasonId: id });
  if (!q.data?.open) return null;
  return <Link href={`/awards/${id}`} className="glass-btn flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full text-center text-sm font-black leading-tight">전체<br />확인</Link>;
}

/** 지난 시즌 전체 확인 (2026-12-24 해이): 챔피언 셋 + 모두의 결과. 버블 없이 다 터뜨린 뒤 화면으로 */
export function SeasonAwards() {
  const [, params] = useRoute("/awards/:id");
  const id = Number(params?.id);
  const h = trpc.rounds.history.useQuery();
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  const s = h.data?.find(x => x.id === id);
  const g = trpc.rounds.gifts.useQuery({ seasonId: id, startDate: s?.startDate ?? "" }, { enabled: !!s }).data;
  const back = <Link href="/awards" className="inline-flex min-h-10 items-center text-sm font-semibold text-primary">‹ 시상식으로</Link>;
  if (h.isLoading) return <div className="py-20 flex justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (!s) return <div className="py-16 text-center space-y-3"><p className="text-sm">시즌을 찾을 수 없어요.</p>{back}</div>;
  return (
    <div className="space-y-2.5">
      {back}
      <section className="text-center pb-1">
        <h1 className="text-2xl md:text-4xl font-semibold break-keep">🏆 {s.name}</h1>
        <p className="text-xs text-muted-foreground mt-0.5">{md(s.startDate)} ~ {md(s.endDate)}</p>
      </section>
      <AwardCard sub="작은 변화를 가장 자주 발견한 크루" title="이게돼 챔피언" gift={g?.itge} desc="" winner={s.byItge[0]?.name ?? "–"} />
      <AwardCard sub="인증을 가장 많이 한 크루" title="꾸준함 챔피언" gift={g?.total} desc="" winner={s.byTotal[0]?.name ?? "–"} />
      <AwardCard sub="방장이 선정한 한 명" title="MVP" gift={g?.mvp} desc="" winner={s.mvp[0]?.name ?? "–"} />
      <AllResults seasonId={id} />
    </div>
  );
}

/** 역대 시상식 막대 (2026-11-22): 기수 · 받은 사람 이름. 누르면 상별로 펼쳐진다 */
function PastAwards() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="pt-8 space-y-2">
      <h2 className="text-center text-2xl font-black py-2">👑 역대 수상자 🏆</h2>
      <AppSeasons open={open} setOpen={setOpen} />
      {PAST_AWARDS.map(s => {
        const names = s.awards.map(a => a.name).join(", ");
        const on = open === s.no;
        return (
          <div key={s.no} className="rounded-2xl border border-white/10 bg-white/[0.06]" style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,.12)" }}>
            <button type="button" onClick={() => setOpen(on ? null : s.no)} className="w-full flex items-center gap-3 px-4 py-3 text-left">
              <span className="shrink-0"><b className="text-primary text-base">{s.no}</b>{s.sub && <span className="ml-1.5 text-[11px] text-muted-foreground">{s.sub}</span>}</span>
              <span className="flex-1 min-w-0 truncate text-sm">{names || <span className="text-muted-foreground">정리 중</span>}</span>
              {s.awards.length > 0 && <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", on && "rotate-180")} />}
            </button>
            {on && s.awards.length > 0 && (
              <div className="px-4 pb-3 space-y-1.5">
                {s.awards.map(a => (
                  <div key={a.label} className="flex items-center gap-2 text-sm">
                    <span className="w-20 shrink-0 text-xs text-primary font-semibold">{a.label}</span>
                    <span className="flex-1 font-semibold">{a.name}</span>
                    {a.note && <span className="text-xs text-muted-foreground">{a.note}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function MvpPicker({ seasonId }: { seasonId: number }) {
  const utils = trpc.useUtils();
  const members = trpc.members.list.useQuery();
  const [uid, setUid] = useState<number | "">("");
  const set = trpc.rounds.setMvp.useMutation({ onSuccess: () => { toast.success("MVP를 정했어요"); utils.rounds.ceremony.invalidate(); } });
  const list = (members.data ?? []) as Array<{ id: number; name: string | null }>;
  return (
    <div className="flex gap-2 pt-1">
      <select value={uid} onChange={e => setUid(e.target.value ? Number(e.target.value) : "")} className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm">
        <option value="">MVP 고르기 (방장만 보여요)</option>
        {list.map(m => <option key={m.id} value={m.id}>{m.name ?? "멤버"}</option>)}
      </select>
      <button type="button" disabled={!uid || set.isPending} className="rounded-xl glass-btn px-4 text-sm font-bold disabled:opacity-40"
        onClick={() => { const m = list.find(x => x.id === uid); if (m) set.mutate({ seasonId, userId: m.id, name: m.name ?? "멤버" }); }}>저장</button>
    </div>
  );
}

/** 선물 정하기 (2026-12-24 해이): 시즌마다 방장이 직접. 비워 두면 '선물 ?'로 보인다 */
function GiftEditor({ seasonId, value }: { seasonId: number; value: { itge: string; total: string; mvp: string } }) {
  const utils = trpc.useUtils();
  const [v, setV] = useState(value);
  const save = trpc.rounds.setGifts.useMutation({ onSuccess: () => { toast.success("선물을 저장했어요"); utils.rounds.gifts.invalidate(); }, onError: () => toast.error("저장하지 못했어요. 다시 눌러 주세요") });
  return (
    <details className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3">
      <summary className="cursor-pointer text-sm font-bold">🎁 선물 정하기 <span className="text-xs font-normal text-muted-foreground">(방장만 보여요)</span></summary>
      <div className="mt-3 space-y-2">
        {([["itge", "이게돼 챔피언"], ["total", "꾸준함 챔피언"], ["mvp", "MVP"]] as const).map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0 text-xs font-semibold text-primary">{l}</span>
            <input value={v[k]} maxLength={40} placeholder="비워 두면 물음표(?)" onChange={e => setV({ ...v, [k]: e.target.value })} className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm" />
          </label>
        ))}
        <button type="button" disabled={save.isPending} onClick={() => save.mutate({ seasonId, ...v })} className="glass-btn h-11 w-full rounded-xl text-sm font-bold disabled:opacity-40">선물 저장</button>
      </div>
    </details>
  );
}

export default function Awards() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const q = trpc.rounds.ceremony.useQuery();
  const cs = q.data?.season;
  const gift = trpc.rounds.gifts.useQuery({ seasonId: cs?.id ?? 0, startDate: cs?.startDate ?? "" }, { enabled: !!cs?.id && !!cs?.startDate }).data;
  trpc.rounds.allResults.useQuery(); // 버블 결과도 시상식과 같이 미리 불러온다 (2026-12-24: 늦게 떠서 사라진 것처럼 보였음)
  if (q.isLoading) return <div className="py-20 flex justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  const d = q.data;
  // 테스트 기간(새 앱 이전에 끝난 옛 회차만 있을 때)에는 다음 시즌 안내
  const old = !d || d.status === "none" || (d.status === "final" && (d.season?.endDate ?? "") < "2026-11-20");
  const live = d?.status === "live";
  const seasonName = old ? "2026 파이널 시즌" : d!.season?.name;
  const range = old ? "11월 24일 ~ 12월 23일" : `${md(d!.season?.startDate)} ~ ${d!.season?.endDate ? md(d!.season.endDate) : "진행 중"}`;
  const byItge = old ? [] : ((d!.byItge ?? []) as W[]);
  const byTotal = old ? [] : ((d!.byTotal ?? []) as W[]);
  const mvp = old ? [] : (((d as any).mvp ?? []) as W[]);
  const wait = old ? "" : "아직 기록이 없어요.";

  return (
    <div>
      <div className="flex flex-col gap-2.5 min-h-[calc(100dvh-15rem)]">
      <section className="text-center pb-1">
        <div className="editorial-eyebrow text-primary mb-1">{live ? "LIVE · 진행 중" : old ? "COMING SOON" : "AWARDS · 최종 발표"}</div>
        <div className="text-lg md:text-xl font-semibold text-foreground/85 break-keep">{seasonName}</div>
        <h1 className="text-2xl md:text-4xl font-semibold">🏆 시상식</h1>
        <p className="text-xs text-muted-foreground mt-0.5">{range}</p>
        {old && <p className="text-[11px] text-primary mt-0.5">시즌이 끝나면 발표돼요</p>}
      </section>

      <AwardCard sub="작은 변화를 가장 자주 발견한 크루" title="이게돼 챔피언" gift={gift?.itge} winner={!old && !live ? byItge[0]?.name : null}
        desc="슈퍼루틴 시즌 동안 “이게 돼!” 하고 나를 가장 많이 칭찬한 크루예요. 여러분이 스스로를 계속 칭찬했으면 좋겠어요. 이 상은 그래서 있어요.">
        {live && <Ranks list={byItge} unit="개" emptyText={wait} />}
        {live && byItge.length > 0 && <p className="text-[11px] text-muted-foreground">지금은 이게돼를 쓴 횟수예요. 최종 챔피언은 방장이 글을 보고 정해요.</p>}
      </AwardCard>

      <AwardCard sub="인증을 가장 많이 한 크루" title="꾸준함 챔피언" gift={gift?.total} winner={!old && !live ? byTotal[0]?.name : null}
        desc="하루도 빠짐없이 나와의 약속을 지킨 크루예요. 꾸준함이 자존감이 되고, 자존감이 인생을 바꿔요.">
        {live && <Ranks list={byTotal} unit="회" emptyText={wait} />}
      </AwardCard>

      <AwardCard sub="방장이 선정한 한 명" title="MVP" gift={gift?.mvp} winner={!old && !live ? mvp[0]?.name : null}
        desc="숫자로는 다 보이지 않는 따뜻한 응원과 에너지로 우리 방을 밝혀 준 크루에게 드려요.">
        
        {isAdmin && !old && d?.season?.id ? <MvpPicker seasonId={d.season.id} /> : null}
      </AwardCard>

      {/* 🏆 수상 자랑하기 (2026-11-22): 최종 발표 후, 상 받은 본인에게만 */}
      {!old && !live && user && ([[byItge[0], "이게돼 챔피언", "작은 변화를 가장 자주 발견한 크루"], [byTotal[0], "꾸준함 챔피언", "인증을 가장 많이 한 크루"], [mvp[0], "MVP", "방장이 선정한 한 명"]] as const)
        .filter(([w]) => w && w.userId === user.id).map(([, title, sub]) => (
          <div key={title} className="flex justify-center">
            <button type="button" className="rounded-full glass-btn px-6 py-3 font-bold"
              onClick={async () => shareToast(await shareAwardCard({ name: user.name ?? "크루", avatar: (user as any).avatarUrl, seasonName: seasonName ?? "", title, sub }), toast)}>
              🏆 {title} 자랑하기
            </button>
          </div>
        ))}
      <p className="text-center text-[11px] text-muted-foreground leading-relaxed">슈퍼루틴 시즌 참여자만 받을 수 있어요.<br />다음 시즌 선물과 당첨자 기준은 바뀔 수 있어요 😊</p>
      {isAdmin && !old && d?.season?.id && gift ? <GiftEditor key={d.season.id} seasonId={d.season.id} value={gift} /> : null}
      </div>
      <AllResults />
      <PastAwards />
    </div>
  );
}
