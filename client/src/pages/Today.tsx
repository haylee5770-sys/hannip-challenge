import { askConfirm } from "@/lib/askConfirm";
import { shrinkFile } from "@/lib/shrinkImage";
import { useState, useMemo, useRef, useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, Sparkles, X, Camera, ScanLine, Images } from "lucide-react";
import { todayLocal } from "@shared/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { PRODUCTS, PRODUCT_ROWS, DAILY_TARGET } from "@/lib/products";
import { quoteOf } from "@/lib/quotes";
import { Link } from "wouter";
import { shareProof, shareTextOf, type ProofCard } from "@/lib/proofCard";
import { kstToday, openBrag } from "@/lib/bragQueue";
import { PendingBrags } from "@/components/BragSheet";
import CropCamera, { canUseInAppCamera } from "@/components/CropCamera";
import { shareBeforeAfterCard, shareToast } from "@/lib/shareCards";
import { loadDecor } from "@/lib/decor";
import { Streamdown } from "streamdown";
import { shareKakao, isKakaoReady } from "@/lib/kakao";

type FeedbackTone = "warning" | "info" | "praise";
type FeedbackItem = { tone: FeedbackTone; text: string };
type ScaleType = "regular" | "inbody_dial" | "inbody_other";

const CATEGORIES = [
  { value: "regular", label: "일반식", caption: "REGULAR MEAL" },
  { value: "smoothie", label: "스무디", caption: "SMOOTHIE" },
  { value: "breakfast", label: "아침", caption: "BREAKFAST" },
  { value: "lunch", label: "점심", caption: "LUNCH" },
  { value: "dinner", label: "저녁", caption: "DINNER" },
  { value: "snack", label: "간식", caption: "SNACK" },
] as const;

type MealCategory =
  | "regular"
  | "smoothie"
  | "breakfast"
  | "lunch"
  | "dinner"
  | "snack";

export default function Today() {
  const [date, setDate] = useState<string>(() => todayLocal());
  const isPast = date < todayLocal();
  const [pastAlert, setPastAlert] = useState(false);
  const blockPast = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest("button,label,input,textarea,select");
    if (!el || el.closest("[data-view-ok]")) return;
    e.preventDefault(); e.stopPropagation();
    setPastAlert(true);
  };
  const sleepToday = trpc.sleep.byDate.useQuery({ date });
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const userName = user?.name ?? "";
  // 자랑하기: 저장 후 인증 카드 이미지를 만들어 공유창(카톡)으로 (2026-11-20)
  const [bragCard, setBragCard] = useState<ProofCard | null>(null);
  const myCounts = trpc.rounds.myCounts.useQuery();
  // 오늘 칸 고르기 (2026-11-21): 수면·식단·물·운동·체중 중 하나만 펼치거나 전체 보기
  const [tab, setTabState] = useState<TodayTab>(() => (localStorage.getItem("hannip_today_tab") as TodayTab) || "sleep");
  const setTab = (v: TodayTab) => { setTabState(v); try { localStorage.setItem("hannip_today_tab", v); } catch {} };
  const show = (k: TodayTab) => tab === "all" || tab === k;
  const watersTodayTop = trpc.waters.byDate.useQuery({ date });
  const weighInTop = trpc.wellness.weighIn.useQuery(undefined, { staleTime: 10 * 60_000 });
  const kakaoShareText: string | null = null;
  /** 새 자랑하기: 이번 회차 안 항목별 번호 + 내 사진 + 피드백 (2026-11-20) */
  // 2026-11-21: 자랑하기를 누른 '그 순간' 바로 공유창을 연다 (휴대폰은 누른 직후에만 공유창을 허락함).
  // 그래서 저장을 기다리지 않고, 화면에 이미 있는 누적 숫자 + 이번에 더하는 개수로 번호를 정한다. 저장은 뒤에서 같이 진행.
  const bragItem: BragFn = (p) => {
    let n: number | undefined;
    const c = myCounts.data?.counts as any;
    if (c) {
      const base = p.item === "meal" || p.item === "smoothie" ? (c.meal ?? 0) + (c.smoothie ?? 0) : (c[p.item] ?? 0);
      n = base + (p.add ?? 1);
    }
    const time = new Date().toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
    // 카톡 자랑 사진에서는 일반식·스무디 모두 '식단'으로 (누적은 둘을 합친 숫자) (2026-11-21)
    const shownLabel = p.item === "meal" || p.item === "smoothie" ? "식단" : p.label;
    const card: ProofCard = { emoji: p.emoji, title: shownLabel, lines: [], userName, date, count: n, add: p.add ?? 1, photo: p.photo, itemLabel: shownLabel, feedback: p.feedback, shareSections: p.shareSections, time, avatar: (user as any)?.avatarUrl ?? null };
    utils.happy.yearProgress.invalidate();
    // 2026-11-24: 공유창을 바로 열지 않고 '저장 완료 → 카톡에 자랑하기' 창을 띄운다 (저장 끊김·여러 번 눌러야 하는 문제)
    openBrag(card);
  };
  const setKakaoShareText = (text: string | null) => {
    if (!text) return;
    const parts = text.replace(/#super_hannip_challenge/g, "").split("\n").map(s => s.trim()).filter(Boolean);
    const first = parts[0] ?? "";
    const m = first.match(/^(\S+)\s+(.*?)(?:\s*완료!?)?$/);
    const card: ProofCard = {
      emoji: m?.[1] ?? "💚",
      title: (m?.[2] ?? first).replace(/인증$/, "").trim() + " 인증",
      lines: parts.slice(1),
      userName,
      date,
    };
    openBrag(card);
  };

  // Weight state
  const myWeights = trpc.weights.myHistory.useQuery();
  const todayWeight = myWeights.data?.find(w => w.recordedDate === date);
  // 어제 체중 (코멘트 계산용)
  const yesterdayDate = useMemo(() => {
    const d = new Date(date + "T00:00:00");
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }, [date]);
  const yesterdayWeight = myWeights.data?.find(w => w.recordedDate === yesterdayDate);
  const [weightKg, setWeightKg] = useState<string>("");
  const weightDeltaInfo = useMemo(() => {
    // 입력 중이면 입력값을 우선으로, 아니면 저장된 오늘 마지막 기록을 기준으로 비교
    const typed = parseFloat(weightKg);
    const today = Number.isFinite(typed)
      ? typed
      : (todayWeight ? parseFloat(String(todayWeight.weightKg)) : null);
    const yest = yesterdayWeight ? parseFloat(String(yesterdayWeight.weightKg)) : null;
    if (today == null || !Number.isFinite(today)) return null;
    if (yest == null) return null;
    const deltaG = Math.round((today - yest) * 1000);
    if (deltaG === 0) return null;
    if (deltaG < 0) {
      return { deltaG, message: `-${Math.abs(deltaG)}g 삭제 성공. 오늘 이걸 망칠 순 없다!`, tone: "loss" as const };
    }
    return { deltaG, message: `+${deltaG}g 지금은 다지는 중. 오늘 이걸 만회할 수 있다!`, tone: "gain" as const };
  }, [weightKg, todayWeight, yesterdayWeight]);
  const [scaleType, setScaleType] = useState<ScaleType>("regular");
  const [skeletalMuscleKg, setSkeletalMuscleKg] = useState<string>("");
  const [bodyFatPercent, setBodyFatPercent] = useState<string>("");
  const [inbodyPhotoBase64, setInbodyPhotoBase64] = useState<string | null>(null);
  const [inbodyAnalyzing, setInbodyAnalyzing] = useState(false);
  const inbodyFileRef = useRef<HTMLInputElement>(null);

  const upsertWeight = trpc.weights.upsert.useMutation({
    onSuccess: () => {
      utils.weights.myHistory.invalidate();
      utils.feed.today.invalidate();
      utils.seasons.myProgress.invalidate();
      utils.rounds.weighStatus.invalidate(); // 빨간 '몸무게 기록' 띠 바로 없애기
      toast.success("체중이 기록되었습니다");
      setInbodyPhotoBase64(null);
      if (inbodyFileRef.current) inbodyFileRef.current.value = "";
      const kg = parseFloat(weightKg);
      const txt = `🏋️ ${userName || "오늘"} 체중 ${Number.isFinite(kg) ? kg.toFixed(1) + "kg" : ""} 인증 완료!\n#super_hannip_challenge`;
      setKakaoShareText(txt.trim());
    },
  });

  const analyzeInbody = trpc.weights.analyzeInbody.useMutation();

  // Goal
  const goal = trpc.goals.mine.useQuery();

  // Meals today
  const myMealsToday = trpc.meals.byMeDate.useQuery({ date });
  const myExercisesToday = trpc.exercises.byMeDate.useQuery({ date });
  // '어제' 체크 자동: 전날 식단·운동 기록
  const mealsPrevDay = trpc.meals.byMeDate.useQuery({ date: shiftDate(date, -1) });
  const exercisesPrevDay = trpc.exercises.byMeDate.useQuery({ date: shiftDate(date, -1) });

  const handleSaveWeight = () => {
    const v = parseFloat(weightKg);
    if (!Number.isFinite(v)) {
      toast.error("체중을 숫자로 입력해 주세요");
      return;
    }
    // 모든 유형에서 사진 필수 (거짓 기록 방지)
    const hasPhoto = !!inbodyPhotoBase64 || !!todayWeight?.inbodyPhotoUrl;
    if (!hasPhoto) {
      toast.error("체중계 사진을 먼저 업로드해 주세요. 사진 인증이 필수입니다.");
      return;
    }
    const sm = scaleType !== "regular" ? parseFloat(skeletalMuscleKg) : NaN;
    const bf = scaleType !== "regular" ? parseFloat(bodyFatPercent) : NaN;
    upsertWeight.mutate({
      recordedDate: date,
      weightKg: v,
      skeletalMuscleKg: Number.isFinite(sm) ? sm : null,
      bodyFatPercent: Number.isFinite(bf) ? bf : null,
      inbodyPhotoBase64: inbodyPhotoBase64 ?? undefined,
    });
    setWeightKg("");
    setSkeletalMuscleKg("");
    setBodyFatPercent("");
  };

  const handleInbodyFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("이미지 파일만 업로드할 수 있어요.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("10MB 이하 이미지만 업로드할 수 있어요.");
      return;
    }

    // 웅일 다운스케일/업스케일 — LLM 비전이 카드 글자를 더 잘 읽도록 보정.
    // 장변이 1600px 이하일 때는 1600px로 업스케일, 1600 초과면 1600px로 다운스케일.
    const normalize = async (rawDataUrl: string): Promise<string> => {
      try {
        const img = new Image();
        const ready = new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error("image load failed"));
        });
        img.src = rawDataUrl;
        await ready;
        const TARGET = 1600;
        const longest = Math.max(img.naturalWidth, img.naturalHeight);
        if (longest === 0) return rawDataUrl;
        const ratio = TARGET / longest;
        const w = Math.round(img.naturalWidth * ratio);
        const h = Math.round(img.naturalHeight * ratio);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return rawDataUrl;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);
        return canvas.toDataURL("image/jpeg", 0.85);
      } catch {
        return rawDataUrl;
      }
    };

    const reader = new FileReader();
    reader.onload = async () => {
      const rawBase64 = reader.result as string;
      const base64 = await normalize(rawBase64);
      setInbodyPhotoBase64(base64);

      // 인바디 다이얼만 AI 자동 인식 실행
      if (scaleType === "inbody_dial") {
        setInbodyAnalyzing(true);
        try {
          const result = await analyzeInbody.mutateAsync({ photoBase64: base64 });
          if (result.weightKg !== null) setWeightKg(result.weightKg.toFixed(1));
          if (result.skeletalMuscleKg !== null) setSkeletalMuscleKg(result.skeletalMuscleKg.toFixed(1));
          if (result.bodyFatPercent !== null) setBodyFatPercent(result.bodyFatPercent.toFixed(1));
          const got = [
            result.weightKg !== null ? "체중" : null,
            result.skeletalMuscleKg !== null ? "근골격" : null,
            result.bodyFatPercent !== null ? "체지방률" : null,
          ].filter(Boolean);
          if (got.length === 3) {
            toast.success(`AI 인식 완료: ${got.join(", ")} · 값이 맞는지 확인 후 저장해 주세요`);
          } else if (got.length > 0) {
            toast.success(`일부 인식: ${got.join(", ")} · 나머지는 직접 입력해 주세요`);
          } else {
            toast.warning("자동 인식이 어려웠어요. 인바디 다이얼 화면을 화면 가득 잡히도록 재촬영 후 다시 올려보세요. 인식이 안 되면 직접 입력 후 사진은 증거로 유지됩니다.");
          }
        } catch (e: any) {
          toast.error(e?.message ?? "분석 중 오류가 발생했어요.");
        } finally {
          setInbodyAnalyzing(false);
        }
      } else {
        toast.success("사진이 등록되었어요. 체중을 입력 후 저장해 주세요.");
      }
    };
    reader.readAsDataURL(file);
  };

  // Season progress (live)
  // 스트릭 + 주간 요약
  const myStreak = trpc.seasons.myStreak.useQuery(undefined, { refetchOnWindowFocus: false });
  const weeklyNudge = trpc.seasons.weeklyNudge.useQuery(undefined, { refetchOnWindowFocus: false });

  return (
    <div>
      {/* 카카오 공유 배너 */}
      {bragCard && (
        <div className="fixed bottom-4 inset-x-4 z-50 rounded-2xl bg-card border border-primary p-4 shadow-xl flex items-center gap-3">
          <span className="text-sm flex-1">저장됐어요! 버튼을 누르면 인증 사진이 카톡으로 가요.</span>
          <Button className="rounded-full" onClick={() => { const c = bragCard; setBragCard(null); shareProof(c); }}>카톡으로 자랑하기</Button>
          <button type="button" onClick={() => setBragCard(null)} className="text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* 우리 방 모토 한 줄 (주간 안내 대신, 2026-11-20) */}

      {/* 2026-11-24 해이: 오늘 탭의 시즌 이름·DAY 줄은 뺌 (1년·나의 변화에서 봄) */}

      {/* 우리 방 모토 — 오늘 칸 위, 가운데 */}
      {/* 점 없이 첫 글자(꾸·자·자·인)만 굵게, 나머지는 얇게 (2026-11-21) */}
      <p className="text-center text-sm md:text-base text-primary mb-3 pt-1 font-light">{(["꾸|준함이 ", "자|존감이 되고, ", "자|존감이 ", "인|생을 바꾼다"]).map((s, i) => { const [h, r] = s.split("|"); return <span key={i}><span className="font-bold">{h}</span>{r}</span>; })}</p>

      {/* 날짜만 따로 한 박스 — 날짜 바로 옆 꽉 찬 ◀ ▶ (2026-11-21) */}
      <div className="rounded-2xl bg-card border border-border px-3 py-3 mb-2">
        <div className="flex items-center justify-center gap-2">
          <button type="button" onClick={() => setDate(shiftDate(date, -1))} className="p-2 text-primary hover:opacity-80" aria-label="이전 날">
            <svg width="14" height="14" viewBox="0 0 10 10" aria-hidden="true"><path d="M8 1 L2 5 L8 9 Z" fill="currentColor" /></svg>
          </button>
          <div className={cn("text-xl md:text-2xl font-semibold tabular-nums whitespace-nowrap", date !== todayLocal() && "text-muted-foreground")}>
            {date === todayLocal() && <span className="text-primary text-2xl md:text-3xl font-bold mr-2">오늘</span>}
            {formatShortDate(date)}
          </div>
          <button
            type="button"
            onClick={() => setDate(shiftDate(date, 1))}
            disabled={date >= todayLocal()}
            className="p-2 text-primary hover:opacity-80 disabled:text-muted-foreground disabled:opacity-25"
            aria-label="다음 날"
          >
            <svg width="14" height="14" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1 L8 5 L2 9 Z" fill="currentColor" /></svg>
          </button>
        </div>
      </div>
      {/* 쉬어가는 시즌 (2026-12-24 해이): 새 시즌 전까지 계속 인증, 번호는 지난 시즌에 이어서 */}
      {(myCounts.data as any)?.rest && <p className="mb-2 text-center text-xs font-semibold text-primary break-keep">🌿 쉬어가는 시즌 · 번호는 그대로 이어져요</p>}
      {/* 명언·어제 돌아보기 한마디 — 박스 밖 빈 공간에 글자만 */}
      <DailyLines date={date} />

      {/* 따·잠·마·음·운 매일 체크 */}
      <DailyChecklist
        date={date}
        autoSlept={!!sleepToday.data}
        autoCleanEat={(mealsPrevDay.data?.length ?? 0) > 0}
        autoExercised={(exercisesPrevDay.data?.length ?? 0) > 0}
      />
      <TodayTabs tab={tab} setTab={setTab} sleepDone={!!sleepToday.data} sleepMin={sleepToday.data?.durationMinutes ?? null} mealN={myMealsToday.data?.length ?? 0} waterMl={watersTodayTop.data?.totalMl ?? 0} exN={myExercisesToday.data?.length ?? 0} weighDone={!!weighInTop.data?.doneThisMonth} weighKg={(weighInTop.data as any)?.lastKg ?? null} />
      {/* 지난 날짜는 보기만: 기록 버튼 회색 유리 + 누르면 안내 팝업 (2026-11-21, 방장 포함 모두) */}
      <PendingBrags date={date} />
      <div className={isPast ? "past-lock" : undefined} onClickCapture={isPast ? blockPast : undefined} onFocusCapture={isPast ? (e) => { const t = e.target as HTMLElement; if (t.matches("input,textarea,select") && !t.closest("[data-view-ok]")) t.blur(); } : undefined}>
      {/* Sleep — 수면 기록 */}
      {show("sleep") && <SleepSection date={date} sleepCount={myCounts.data?.counts.wake} onBrag={bragItem} />}


      {/* Meals — 식단 기록 (독립 섹션) */}
      {show("meal") && <section className="relative mb-4 rounded-2xl bg-card border border-border p-5 md:p-7">
        <MealsSection
          date={date}
          meals={myMealsToday.data ?? []}
          mealCount={myCounts.data ? myCounts.data.counts.meal + myCounts.data.counts.smoothie : undefined}
          userName={userName}
          onChange={() => {
            utils.rounds.myCounts.invalidate(); utils.wellness.intake.invalidate();
            utils.meals.byMeDate.invalidate();
            utils.feed.today.invalidate();
            utils.seasons.myProgress.invalidate();
          }}
          onBrag={bragItem}
        />
      </section>}

      {/* Water — 물 기록 (사진 + 용량, 독립 섹션) */}
      {show("water") && <section className="relative mb-4 rounded-2xl bg-card border border-border p-5 md:p-7">
        <WaterSection date={date} waterCount={myCounts.data?.counts.water} userName={userName} onBrag={bragItem} />
      </section>}

      {/* Exercise — 운동 기록 */}
      {show("exercise") && <section className="relative mb-4 rounded-2xl bg-card border border-border p-5 md:p-7">
        <ExerciseSection
          date={date}
          exercises={myExercisesToday.data ?? []}
          exerciseCount={myCounts.data?.counts.exercise}
          userName={userName}
          onChange={() => {
            utils.rounds.myCounts.invalidate(); utils.wellness.intake.invalidate();
            utils.exercises.byMeDate.invalidate();
            utils.feed.today.invalidate();
            utils.seasons.myProgress.invalidate();
          }}
          onBrag={bragItem}
        />
      </section>}
      {/* 체중 — 한 달에 한 번 (2026-11-21 새로: 체중계 종류 선택 없이 큰 버튼 → 사진 올리면 AI가 읽고, 골격근 kg · 체지방률 %로 통일) */}
      {show("weight") && <section id="weight" className="relative mb-4 rounded-2xl bg-card border border-border p-5 md:p-7">
        <WeightSection date={date} userName={userName} onBrag={bragItem} weightCount={myCounts.data?.counts.weight} />
      </section>}
      </div>
      <Popup open={pastAlert} onClose={() => setPastAlert(false)}>
        <div className="text-center py-3">
          <div className="text-3xl mb-2">🔒</div>
          <p className="font-semibold mb-1">지난 날짜는 볼 수만 있어요</p>
          <p className="text-sm text-muted-foreground">기록·수정·삭제는 그날 안에만 할 수 있어요.</p>
          <Button className="mt-4 glass-btn h-10 px-6" data-view-ok onClick={() => { setPastAlert(false); setDate(todayLocal()); }}>오늘로 가기</Button>
        </div>
      </Popup>
    </div>
  );
}

/* ----------------- Weight Section (2026-11-21) ----------------- */
function WeightSection({ date, userName, onBrag, weightCount }: { date: string; userName?: string; onBrag?: BragFn; weightCount?: number }) {
  const utils = trpc.useUtils();
  const history = trpc.weights.myHistory.useQuery({});
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [w, setW] = useState("");
  const [smm, setSmm] = useState("");
  const [bf, setBf] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const analyze = trpc.wellness.analyzeScale.useMutation();
  const save = trpc.weights.upsert.useMutation({ onError: (e) => toast.error(e.message) });
  const list = (history.data ?? []).slice().sort((a, b) => a.recordedDate.localeCompare(b.recordedDate));
  const prev = list.filter(x => x.recordedDate < date).slice(-1)[0];

  const onFile = (file: File) => {
    const r = new FileReader();
    r.onload = async () => {
      // 글자를 잘 읽도록 긴 변 1600px로 맞춤
      const raw = r.result as string;
      const img = new Image(); img.src = raw; await new Promise(res => { img.onload = res; img.onerror = res; });
      const k = 1600 / Math.max(img.naturalWidth || 1600, img.naturalHeight || 1600);
      const c = document.createElement("canvas"); c.width = Math.round((img.naturalWidth || 1600) * k); c.height = Math.round((img.naturalHeight || 1600) * k);
      const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const data = img.naturalWidth ? c.toDataURL("image/jpeg", 0.85) : raw;
      setPhoto(data); setNotes([]);
      try {
        const a = await analyze.mutateAsync({ photoBase64: data });
        if (a.weightKg) setW(String(a.weightKg)); if (a.skeletalMuscleKg) setSmm(String(a.skeletalMuscleKg)); if (a.bodyFatPercent) setBf(String(a.bodyFatPercent));
        setNotes(a.notes);
        toast.success("사진에서 숫자를 읽었어요. 맞는지 확인해 주세요.");
      } catch { toast.error("자동으로 읽지 못했어요. 직접 입력해 주세요."); }
    };
    r.readAsDataURL(file);
  };
  const submit = async () => {
    const kg = parseFloat(w);
    if (!photo) return toast.error("체중계 사진을 올려 주세요. 사진 인증이 필수예요.");
    if (!Number.isFinite(kg)) return toast.error("체중을 입력해 주세요.");
    const s = parseFloat(smm), b = parseFloat(bf);
    // 누른 순간 바로 카톡 공유창 (저장은 뒤에서). 같은 날 다시 재면 번호는 그대로
    const diff = prev ? Math.round((kg - prev.weightKg) * 10) / 10 : null;
    onBrag?.({
      item: "weight", label: "체중", emoji: "⚖️", photo, add: list.some(x => x.recordedDate === date) ? 0 : 1,
      feedback: [`${kg}kg`, Number.isFinite(s) ? `골격근 ${s}kg` : null, Number.isFinite(b) ? `체지방률 ${b}%` : null, diff != null ? `지난번보다 ${diff > 0 ? "+" : ""}${diff}kg` : null].filter(Boolean).join(" · "),
    });
    try {
      await save.mutateAsync({ recordedDate: date, weightKg: kg, skeletalMuscleKg: Number.isFinite(s) ? s : null, bodyFatPercent: Number.isFinite(b) ? b : null, inbodyPhotoBase64: photo });
    } catch { toast.error("저장이 안 됐어요. 기록이 남지 않았으니 다시 눌러 주세요."); return; }
    utils.weights.myHistory.invalidate(); utils.wellness.weighIn.invalidate(); utils.wellness.intake.invalidate(); utils.rounds.myCounts.invalidate();
    utils.rounds.weighStatus.invalidate(); // 빨간 '몸무게 기록' 띠 바로 없애기
    setOpen(false); setPhoto(null); setW(""); setSmm(""); setBf(""); setNotes([]);
  };

  return (
    <div className="space-y-3">
      <SectionTitle extra={<p className="text-xs text-muted-foreground mt-1"><b className="text-foreground">시즌 시작과 끝</b>에 한 번씩, 아침 공복에 재요.</p>}>
        {userName ? `${userName} 한 달 체중` : "한 달 체중"}
      </SectionTitle>
      {!open && <AddButton label="체중 기록 추가" onClick={() => setOpen(true)} count={weightCount} />}
      {open && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <p className="text-sm">사진을 올리면 <b className="text-primary">AI가 체중·골격근량·체지방률을 자동으로 읽어요.</b></p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            기기마다 단위가 달라도 <b className="text-foreground">골격근량은 kg, 체지방률은 %</b>로 맞춰 저장해요. 그래야 대시보드에서 오르내림을 비교할 수 있어요.
            일반 체중계는 체중만 읽혀요. AI 인식은 오류가 있을 수 있으니 숫자를 꼭 확인하고, 직접 고쳐도 돼요.
          </p>
          <div className="flex items-center gap-3">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={analyze.isPending}
              className={cn("w-16 h-16 rounded-lg border border-primary/70 hover:bg-primary/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors overflow-hidden", !photo && !analyze.isPending && "nudge")}>
              {analyze.isPending ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : photo ? <img src={photo} alt="" className="w-full h-full object-cover" /> : <AlbumIcon />}
            </button>
            {!analyze.isPending && <ShootBox onFile={onFile} />}
            <span className="text-[11px] text-muted-foreground">{analyze.isPending ? "AI가 읽는 중…" : photo ? "누르면 다른 사진으로 바꿔요" : "체중계 사진 (필수)"}</span>
          </div>
          {notes.length > 0 && <div className="space-y-1">{notes.map((n, i) => <p key={i} className="text-[11px] text-amber-200">ⓘ {n}</p>)}</div>}
          <div className="grid grid-cols-3 gap-2">
            {([["체중 (kg)*", w, setW], ["골격근량 (kg)", smm, setSmm], ["체지방률 (%)", bf, setBf]] as const).map(([label, v, set]) => (
              <label key={label} className="text-[11px] text-muted-foreground">{label}
                <input inputMode="decimal" value={v} onChange={e => set(e.target.value)} placeholder="-" className="mt-0.5 w-full h-11 rounded-lg border border-border bg-transparent px-2 text-lg font-semibold text-foreground" />
              </label>
            ))}
          </div>
          <div className={ACTIONS_ROW}>
            <Button variant="ghost" onClick={() => { setOpen(false); setPhoto(null); setNotes([]); }} className={CANCEL_BTN}>취소</Button>
            <Button onClick={submit} disabled={save.isPending} className={cn(BRAG_BTN, !!photo && !!w && !save.isPending && "nudge")}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "자랑하기"}</Button>
          </div>
        </div>
      )}
      {/* 가장 최근 기록 하나 + 지난번보다 변화 (전체는 대시보드) (2026-11-21) */}
      {list.length > 0 && (() => {
        const last = list[list.length - 1];
        const before = list.length > 1 ? list[list.length - 2] : null;
        const d = (a: number | null, b: number | null | undefined) => (a != null && b != null ? Math.round((a - b) * 10) / 10 : null);
        const fmt = (v: number | null, unit: string, goodDown: boolean) => v == null || v === 0 ? null
          : <span className={(v < 0) === goodDown ? "text-primary" : "text-rose-300"}>{v > 0 ? "+" : ""}{v}{unit}</span>;
        const dw = d(last.weightKg, before?.weightKg);
        const dm = d(last.skeletalMuscleKg, before?.skeletalMuscleKg);
        const df = d(last.bodyFatPercent, before?.bodyFatPercent);
        return (
          <div className="rounded-xl bg-background/50 border border-border px-3 py-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-muted-foreground">최근 기록 · {last.recordedDate.slice(2).replace(/-/g, ".")}</span>
              <Link href="/dashboard" className="text-xs text-muted-foreground underline shrink-0">전체 보기 →</Link>
            </div>
            <div className="mt-1">
              <b className="text-primary text-lg">{last.weightKg}kg</b>
              {last.skeletalMuscleKg != null ? <span> · 골격근 {last.skeletalMuscleKg}kg</span> : null}
              {last.bodyFatPercent != null ? <span> · 체지방률 {last.bodyFatPercent}%</span> : null}
            </div>
            {before && (dw || dm || df) ? (
              <div className="mt-0.5 text-xs text-muted-foreground">
                지난번보다 {[fmt(dw, "kg", true), dm ? <>골격근 {fmt(dm, "kg", false)}</> : null, df ? <>체지방률 {fmt(df, "%", true)}</> : null]
                  .filter(Boolean).map((el, i) => <span key={i}>{i > 0 ? " · " : ""}{el}</span>)}
              </div>
            ) : null}
          </div>
        );
      })()}
    </div>
  );
}

/* ----------------- Meals Section ----------------- */
type MealRow = {
  id: number;
  category: MealCategory;
  description: string | null;
  carbsG: number;
  proteinG: number;
  fatG: number;
  vegetableG: number;
  waterMl: number;
  aiComment: string | null;
  photos: { id: number; url: string }[];
};

function MealsSection({
  date,
  meals,
  mealCount,
  userName,
  onChange,
  onBrag,
}: {
  date: string;
  meals: MealRow[];
  mealCount?: number;
  userName?: string;
  onChange: () => void;
  onBrag?: BragFn;
}) {
  const [creating, setCreating] = useState(false);
  const isBragged = useBraggedOn(date);
  const [openId, setOpenId] = useState<number | null>(null);
  const opened = meals.find(m => m.id === openId);

  return (
    <div className="space-y-4">
      <SectionTitle>{userName ? `${userName} 식단 기록` : "식단 기록"}</SectionTitle>
      {!creating && <AddButton label="식사 기록 추가" onClick={() => setCreating(true)} count={mealCount} />}
      {creating && (
        <MealForm
          date={date}
          mealsToday={meals.map(m => ({ category: m.category, carbsG: m.carbsG, proteinG: m.proteinG, fatG: m.fatG, vegetableG: m.vegetableG, waterMl: m.waterMl }))}
          onCancel={() => setCreating(false)}
          onBragNow={onBrag}
          onCreated={() => { setCreating(false); onChange(); }}
        />
      )}
      {/* 오늘 기록: 메달 (누르면 자세히 · 코멘트 · 삭제) */}
      <Medals
        items={(() => { const n = { s: 0, r: 0 }; return meals.slice().sort((a, b) => a.id - b.id).map(m => { const sm = m.category === "smoothie"; const sub = sm ? "스무디" : "일반식";
          if (!isBragged("meal", m.id)) return { id: m.id, label: offLabel(date), sub, off: true };
          const k = sm ? ++n.s : ++n.r; return { id: m.id, label: `${k}회`, sub }; }); })()}
        onOpen={setOpenId}
      />
      <DailyNutritionTotals meals={meals} date={date} />
      <Popup open={!!opened} onClose={() => setOpenId(null)}>
        {opened && <MealCard meal={opened} onChange={() => { onChange(); setOpenId(null); }} />}
      </Popup>
    </div>
  );
}

function MealForm({
  date,
  mealsToday,
  onCancel,
  onCreated,
  onBragNow,
}: {
  date: string;
  mealsToday: Array<{
    category: MealCategory;
    carbsG: number; proteinG: number; fatG: number; vegetableG: number; waterMl: number;
  }>;
  onCancel: () => void;
  onCreated: () => void;
  onBragNow?: BragFn;
}) {
  const [category, setCategory] = useState<MealCategory>("regular");
  const isSmoothie = category === "smoothie";
  const [description, setDescription] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [fatG, setFatG] = useState("");
  // 2026-11-23: 야채는 g이 아니라 먹었나/안 먹었나 (저장은 vegetableG 1 / 0, 0보다 크면 먹음)
  const [veg, setVeg] = useState(false);
  const [waterMl, setWaterMl] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [analyzed, setAnalyzed] = useState(false);
  const [needPhoto, setNeedPhoto] = useState(false);
  // 스무디·퓨레 버튼으로 고른 개수 (id → 개수)
  const [picked, setPicked] = useState<Record<string, number>>({});
  const pickedList = PRODUCTS.flatMap(p => Array.from({ length: picked[p.id] ?? 0 }, () => p));
  // 2026-11-23: AI 힌트 한 줄 + 음식별 g (g을 고치면 그 음식 탄단지가 비율대로 다시 계산)
  const [hint, setHint] = useState("");
  type AiItem = { name: string; grams: number; carbsG: number; proteinG: number; fatG: number; vegetableG: number };
  const [aiItems, setAiItems] = useState<{ base: AiItem; grams: string }[]>([]);
  /** 메모 칸에서 "수육 150g" 숫자를 고쳐도 탄단지가 다시 계산되게 (2026-11-23 해이 요청) */
  const onMemoChange = (text: string) => {
    setDescription(text);
    if (!aiItems.length) return;
    const segs = text.split(/[,，\n]/).map(s => s.trim()).filter(Boolean);
    const norm = (s: string) => s.replace(/\s+/g, "");
    let changed = false;
    const next = aiItems.map((r, i) => {
      const seg = segs.find(s => norm(s).startsWith(norm(r.base.name))) ?? (segs.length === aiItems.length ? segs[i] : undefined);
      const m = seg?.match(/(\d+)\s*g\s*$/i);
      if (m && m[1] !== r.grams) { changed = true; return { ...r, grams: m[1] }; }
      return r;
    });
    if (changed) { setAiItems(next); applyItems(next, true); }
  };
  const applyItems = (rows: { base: AiItem; grams: string }[], keepMemo = false) => {
    const t = { c: 0, p: 0, f: 0, v: 0 };
    const parts: string[] = [];
    for (const r of rows) {
      const g = Math.max(0, parseInt(r.grams) || 0);
      const k = r.base.grams > 0 ? g / r.base.grams : 0;
      t.c += r.base.carbsG * k; t.p += r.base.proteinG * k; t.f += r.base.fatG * k; t.v += r.base.vegetableG * k;
      parts.push(`${r.base.name} ${g}g`);
    }
    setCarbsG(String(Math.round(t.c))); setProteinG(String(Math.round(t.p))); setFatG(String(Math.round(t.f))); setVeg(t.v > 0);
    if (!keepMemo) setDescription(parts.join(", "));
  };
  const analyze = trpc.meals.analyzePhoto.useMutation({
    onSuccess: (r) => {
      if (r.foods) setDescription(r.foods);
      setCarbsG(String(r.carbsG)); setProteinG(String(r.proteinG)); setFatG(String(r.fatG)); setVeg(r.vegetableG > 0);
      setAiItems((r.items ?? []).map(it => ({ base: it, grams: String(it.grams) })));
      setAnalyzed(true);
      toast.success("AI가 사진을 분석했어요. 음식별 g이나 숫자는 고칠 수 있어요.");
    },
    onError: (e) => toast.error(e.message || "분석에 실패했어요. 숫자를 직접 넣어 주세요."),
  });

  const numbers = useMemo(() => ({
    carbsG: parseInt(carbsG) || 0,
    proteinG: parseInt(proteinG) || 0,
    fatG: parseInt(fatG) || 0,
    vegetableG: veg ? 1 : 0,
    waterMl: parseInt(waterMl) || 0,
  }), [carbsG, proteinG, fatG, veg, waterMl]);

  // 2026-11-25 해이: 카톡 글에 '오늘 총 섭취'와 '야채'를 한 줄씩 (이번 것까지 더한 값)
  const dayTotalSections = (c: number, p: number, f: number, vegNow: boolean, add: number) => {
    const tc = mealsToday.reduce((a, m) => a + (m.carbsG || 0), 0) + c;
    const tp = mealsToday.reduce((a, m) => a + (m.proteinG || 0), 0) + p;
    const tf = mealsToday.reduce((a, m) => a + (m.fatG || 0), 0) + f;
    const vegToday = vegNow || mealsToday.some(m => (m.vegetableG || 0) > 0);
    return [
      { label: `오늘 총 섭취 (${mealsToday.length + add}번째)`, value: `탄 ${tc}g · 단 ${tp}g · 지 ${tf}g` },
      { label: "야채", value: vegToday ? "🥬 오늘 먹었어요" : "아직 안 먹었어요" },
    ];
  };
  const feedback = trpc.meals.feedback.useQuery(
    { ...numbers, mealsToday },
    { enabled: numbers.carbsG + numbers.proteinG + numbers.fatG + numbers.vegetableG + numbers.waterMl > 0 }
  );

  const create = trpc.meals.create.useMutation({
    onSuccess: () => { toast.success("식사가 기록되었습니다"); },
    onError: (e) => toast.error(e.message),
  });

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    const maxAllowed = isSmoothie ? 8 : 4;
    const arr = Array.from(files).slice(0, maxAllowed - photos.length);
    const results: string[] = [];
    for (const f of arr) {
      if (f.size > 30 * 1024 * 1024) {
        toast.error("사진이 너무 커요 (30MB 이하)");
        continue;
      }
      const b64 = await shrinkFile(f); // 2026-11-22: 긴 변 1080px로 줄여서 저장
      results.push(b64);
    }
    setPhotos((prev) => [...prev, ...results]);
    setNeedPhoto(false);
  };

  // 다음에 누를 버튼 반짝임 (사진 → 자동 채우기 → 자랑하기)
  const ready = isSmoothie ? photos.length > 0 && pickedList.length > 0 : photos.length > 0 && (analyzed || numbers.carbsG + numbers.proteinG + numbers.fatG > 0);
  const photoThumbs = photos.map((p, idx) => (
    <div key={idx} className="relative w-16 h-16 rounded-lg border hairline overflow-hidden">
      <img src={p} alt="" className="w-full h-full object-cover" />
      <button onClick={() => setPhotos(prev => prev.filter((_, i) => i !== idx))} className="absolute top-1 right-1 bg-background/80 rounded-full p-0.5">
        <X className="h-3 w-3" />
      </button>
    </div>
  ));
  const cameraBox = (
    <label className={cn("w-16 h-16 rounded-lg border border-primary/70 hover:bg-primary/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors", (needPhoto || photos.length === 0) && "nudge")}>
      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
      <AlbumIcon />
    </label>
  );
  const cameraBoxes = (<>{cameraBox}<ShootBox onFile={f => handleFiles([f])} /></>);

  return (
    <div className="rounded-xl border border-border p-4">
      <div className="flex items-center justify-between mb-3 pb-2 border-b hairline">
        <h3 className="text-base font-semibold">새 식사 기록</h3>
        <button onClick={onCancel}>
          <X className="h-5 w-5 text-muted-foreground hover:text-foreground" />
        </button>
      </div>

      {/* Category toggle: 일반식 / 스무디 두 개 중 하나를 명확하게 선택 */}
      <div className="mb-5">
        <Label className="editorial-eyebrow text-muted-foreground mb-2 block">CATEGORY</Label>
        <div className="grid grid-cols-2 gap-3">
          {(["regular", "smoothie"] as const).map((v) => {
            const c = CATEGORIES.find(x => x.value === v)!;
            const active = category === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => setCategory(v)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left transition-colors",
                  active ? "bg-foreground text-background border-foreground" : "hover:bg-secondary/40"
                )}
              >
                <div className="editorial-eyebrow opacity-70">{c.caption}</div>
                <div className="text-sm font-semibold">{c.label}</div>
              </button>
            );
          })}
        </div>
        {isSmoothie && (
          <p className="mt-2 font-serif italic text-xs text-muted-foreground">
            인증 한 번에 하나만 골라요. 영양소는 자동으로 들어가요.
          </p>
        )}
      </div>

      {/* 스무디·퓨레 버튼 (2026-11-20) */}
      {isSmoothie && (
        <div className="mb-4 space-y-2">
          {PRODUCT_ROWS.map(row => (
            <div key={row}>
              <div className="text-[11px] text-muted-foreground mb-1">{row}</div>
              <div className="grid grid-cols-3 gap-2">
                {PRODUCTS.filter(p => p.row === row).map(p => {
                  const n = picked[p.id] ?? 0;
                  return (
                    <div key={p.id} className={cn("relative rounded-lg border transition-colors", n > 0 ? "border-primary bg-primary/15" : "border-border")}>
                      {/* 한 번 인증 = 한 개만 (2026-11-21): 다른 걸 누르면 바뀌고, 같은 걸 다시 누르면 취소 */}
                      <button
                        type="button"
                        onClick={() => setPicked(prev => (prev[p.id] ? {} : { [p.id]: 1 }))}
                        className="w-full h-full min-h-[44px] px-2 py-2 text-xs flex items-center justify-center gap-1.5"
                      >
                        <span className="shrink-0 w-2.5 h-2.5 rounded-full" style={{ background: p.color }} />
                        <span className="text-left leading-tight break-keep">{p.name}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {pickedList.length > 0 && (
            <div className="text-sm text-muted-foreground">
              {pickedList.map(p => p.name).join("")} · 탄 {pickedList.reduce((a, p) => a + p.carbsG, 0)}g · 단 {pickedList.reduce((a, p) => a + p.proteinG, 0)}g · 지 {pickedList.reduce((a, p) => a + p.fatG, 0)}g
            </div>
          )}
        </div>
      )}

      {!isSmoothie && (
        <>
          {/* 사진 → 바로 옆 '사진으로 자동 채우기' (2026-11-21: 메모 위로 올림) */}
          <div className="mb-3">
            <Label className="editorial-eyebrow text-muted-foreground mb-2 block">PHOTOS (최대 4장)</Label>
            <input
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              maxLength={300}
              placeholder="AI에게 힌트 (선택) 예) 수육 앞다리, 새우젓, 밥 반 공기"
              className="w-full mb-3 rounded-lg border border-border bg-transparent px-3 py-2.5 text-base outline-none focus:border-primary"
            />
            <div className="flex flex-wrap items-center gap-3">
              {photoThumbs}
              {photos.length < 4 && cameraBoxes}
              <Button
                type="button"
                variant="outline"
                disabled={photos.length === 0 || analyze.isPending}
                onClick={() => analyze.mutate({ photoBase64: photos.slice(0, 4), hint: hint.trim() || undefined })}
                className={cn("rounded-xl border-primary text-primary h-11", photos.length > 0 && !analyzed && !analyze.isPending && "nudge")}
              >
                {analyze.isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />AI가 보는 중…</> : <><Sparkles className="h-4 w-4 mr-2" />사진으로 자동 채우기</>}
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">사진을 올리고 바로 옆 버튼을 누르세요. <b className="text-foreground">접시 옆에 숟가락·젓가락이 같이 나오게 찍고, 힌트를 한 줄 적으면 더 정확해요.</b><br /><b className="text-primary">AI 인식은 어림값이에요.</b> 아래에서 음식별 g이나 숫자를 고칠 수 있어요.</p>
          </div>

          {/* AI가 나눈 음식별 양 — g을 고치면 탄단지가 다시 계산돼요 (2026-11-23) */}
          {aiItems.length > 0 && (
            <div className="mb-4 rounded-lg border border-primary/40 p-3 space-y-2">
              <div className="text-xs text-muted-foreground">AI가 본 음식 · <b className="text-foreground">g을 고치면 탄단지가 다시 계산돼요</b></div>
              {aiItems.map((r, i) => {
                const g = parseInt(r.grams) || 0; const k = r.base.grams > 0 ? g / r.base.grams : 0;
                return (
                  <div key={i} className="flex items-center gap-2">
                    <span className="flex-1 min-w-0 text-sm break-keep">{r.base.name}
                      <span className="block text-[11px] text-muted-foreground">탄 {Math.round(r.base.carbsG * k)} · 단 {Math.round(r.base.proteinG * k)} · 지 {Math.round(r.base.fatG * k)}</span>
                    </span>
                    <input
                      inputMode="numeric"
                      value={r.grams}
                      onChange={(e) => {
                        const next = aiItems.map((x, j) => j === i ? { ...x, grams: e.target.value.replace(/[^0-9]/g, "") } : x);
                        setAiItems(next); applyItems(next);
                      }}
                      className="w-20 rounded-lg border border-border bg-transparent px-2 py-1.5 text-right text-base outline-none focus:border-primary"
                    />
                    <span className="text-sm text-muted-foreground">g</span>
                    <button type="button" aria-label="빼기" onClick={() => { const next = aiItems.filter((_, j) => j !== i); setAiItems(next); applyItems(next); }}>
                      <X className="h-4 w-4 text-muted-foreground" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mb-5">
            <Label className="editorial-eyebrow text-muted-foreground mb-2 block">메모 (선택)</Label>
            <Textarea
              value={description}
              onChange={(e) => onMemoChange(e.target.value)}
              placeholder="예) 현미밥, 닭가슴살 샐러드, 사과 한 알"
              className="rounded-none border-foreground/30 font-serif"
              rows={2}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 mb-3">
            <NutrientInput label="탄수화물" suffix="g" value={carbsG} onChange={setCarbsG} />
            <NutrientInput label="단백질" suffix="g" value={proteinG} onChange={setProteinG} />
            <NutrientInput label="지방" suffix="g" value={fatG} onChange={setFatG} />
          </div>
          {/* 야채는 g이 아니라 먹었는지만 (2026-11-23 해이 결정) */}
          <button
            type="button"
            onClick={() => setVeg(v => !v)}
            className={cn("w-full mb-5 rounded-xl border py-3 text-base font-bold transition-colors",
              veg ? "border-primary bg-primary/20 text-primary" : "border-border text-muted-foreground")}
          >
            🥬 야채 먹었어요 {veg ? "✓" : ""}
          </button>

          {/* Live feedback (물은 별도 섹션에서 입력하므로 waterMl=0으로 전송하여 잠재 피드백은 다른 끌니 종합에 사용) */}
          {feedback.data && feedback.data.length > 0 && (
            <div className="mb-5 space-y-2">
              {feedback.data.map((f: FeedbackItem, idx: number) => (
                <FeedbackPill key={idx} item={f} />
              ))}
            </div>
          )}
        </>
      )}

      {/* 스무디 사진 */}
      {isSmoothie && (
        <div className="mb-5">
          <Label className="editorial-eyebrow text-muted-foreground mb-2 block">PHOTOS · 사진 1장 = 인증 1회</Label>
          <div className="flex flex-wrap gap-3">
            {photoThumbs}
            {photos.length < 8 && cameraBoxes}
          </div>
        </div>
      )}

      <div className={ACTIONS_ROW}>
        <Button variant="ghost" onClick={onCancel} className={CANCEL_BTN}>취소</Button>
        <Button
          onClick={async () => {
            if (isSmoothie) {
              if (photos.length === 0) {
                toast.error("스무디 사진을 1장 이상 첨부해 주세요"); setNeedPhoto(true);
                return;
              }
              // 누른 순간 바로 카톡 공유창 (저장은 뒤에서)
              onBragNow?.({
                item: "smoothie", label: "스무디", emoji: "🥤", photo: photos[0], add: pickedList.length || photos.length,
                feedback: pickedList.length
                  ? `${pickedList.map(p => p.name).join(" · ")} · 탄 ${pickedList.reduce((a, p) => a + p.carbsG, 0)}g · 단 ${pickedList.reduce((a, p) => a + p.proteinG, 0)}g · 지 ${pickedList.reduce((a, p) => a + p.fatG, 0)}g`
                  : "오늘도 스무디로 몸을 챙겼어요",
                shareSections: pickedList.length ? [
                  { label: "먹은 음식", value: pickedList.map(p => p.name).join(", ") },
                  { label: "영양소", value: `탄 ${pickedList.reduce((a, p) => a + p.carbsG, 0)}g · 단 ${pickedList.reduce((a, p) => a + p.proteinG, 0)}g · 지 ${pickedList.reduce((a, p) => a + p.fatG, 0)}g` },
                  ...dayTotalSections(pickedList.reduce((a, p) => a + p.carbsG, 0), pickedList.reduce((a, p) => a + p.proteinG, 0), pickedList.reduce((a, p) => a + p.fatG, 0), false, pickedList.length),
                ] : undefined,
              });
              try {
                if (pickedList.length > 0) {
                  // 고른 스무디 1개 = 인증 1회. 사진은 순서대로 붙이고 남는 사진은 첫 기록에 붙인다.
                  for (let i = 0; i < pickedList.length; i++) {
                    const p = pickedList[i];
                    const ph = i === 0 ? [photos[0], ...photos.slice(pickedList.length)] : photos[i] ? [photos[i]] : [];
                    await create.mutateAsync({
                      recordedDate: date,
                      category: "smoothie",
                      description: p.name,
                      carbsG: p.carbsG, proteinG: p.proteinG, fatG: p.fatG, vegetableG: p.vegetableG,
                      photoBase64: ph.filter(Boolean).slice(0, 8),
                    });
                  }
                } else {
                  // 버튼을 안 고른 경우: 예전처럼 사진 N장 = 인증 N회
                  for (const p of photos) {
                    await create.mutateAsync({ recordedDate: date, category: "smoothie", photoBase64: [p] });
                  }
                }
                onCreated();
              } catch (e) {
                toast.error("저장이 안 됐어요. 기록이 남지 않았으니 다시 눌러 주세요.");
                return;
              }
              return;
            }
            // 일반식: 사진 필수 검사
            if (photos.length === 0) {
              toast.error("식단 사진을 1장 이상 첨부해 주세요"); setNeedPhoto(true);
              return;
            }
            onBragNow?.({
              item: "meal", label: "일반식", emoji: "🥗", photo: photos[0],
              feedback: `${description.trim() || "건강한 한 끼"} · 탄 ${numbers.carbsG}g · 단 ${numbers.proteinG}g · 지 ${numbers.fatG}g${veg ? " · 🥬야채" : ""}`,
              // 카톡 글은 줄을 나눠 한눈에 (2026-11-23 해이 요청)
              shareSections: [
                { label: "먹은 음식", value: description.trim() || "건강한 한 끼" },
                { label: "영양소", value: `탄 ${numbers.carbsG}g · 단 ${numbers.proteinG}g · 지 ${numbers.fatG}g${veg ? " · 🥬야채 먹음" : ""}` },
                ...dayTotalSections(numbers.carbsG, numbers.proteinG, numbers.fatG, !!veg, 1),
              ],
            });
            try {
              await create.mutateAsync({
                recordedDate: date,
                category,
                description: description.trim() || undefined,
                ...numbers,
                photoBase64: photos,
              });
            } catch { toast.error("저장이 안 됐어요. 기록이 남지 않았으니 다시 눌러 주세요."); return; }
            onCreated();
          }}
          disabled={create.isPending}
          className={cn(BRAG_BTN, ready && !create.isPending && "nudge")}
        >
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "자랑하기"}
        </Button>
      </div>
    </div>
  );
}

function DailyNutritionTotals({ meals, date }: { meals: MealRow[]; date: string }) {
  // 2026-11-21: 내 몸(키·몸무게·나이·성별·활동량)과 그날 운동으로 계산한 권장량 + 부족/넘침 한 줄
  const intake = trpc.wellness.intake.useQuery({ date }, { staleTime: 30_000 });
  const [showBasis, setShowBasis] = useState(false);
  const T = intake.data?.targets ?? DAILY_TARGET;
  const sum = meals.reduce(
    (a, m) => ({ carbsG: a.carbsG + (m.carbsG || 0), proteinG: a.proteinG + (m.proteinG || 0), fatG: a.fatG + (m.fatG || 0), vegetableG: a.vegetableG + (m.vegetableG || 0) }),
    { carbsG: 0, proteinG: 0, fatG: 0, vegetableG: 0 },
  );
  const rows: Array<{ k: keyof typeof sum; label: string }> = [
    { k: "carbsG", label: "탄수화물" },
    { k: "proteinG", label: "단백질" },
    { k: "fatG", label: "지방" },
  ];
  // 2026-11-23: 야채는 g 막대 대신 '야채 먹은 끼니' 수로
  const regularMeals = meals.filter(m => m.category !== "smoothie");
  const vegMeals = regularMeals.filter(m => (m.vegetableG || 0) > 0).length;
  return (
    <div className="pt-2">
      <div className="editorial-eyebrow text-primary mb-3">TODAY TOTAL · 오늘 먹은 양</div>
      <div className="space-y-3">
        {rows.map(r => {
          const v = sum[r.k];
          const target = (T as any)[r.k] as number;
          const pct = Math.min(100, Math.round((v / target) * 100));
          return (
            <div key={r.k}>
              <div className="flex justify-between text-sm mb-1">
                <span>{r.label}</span>
                <span className="tabular-nums"><b className={v >= target ? "text-primary" : ""}>{v}g</b><span className="text-muted-foreground"> / {target}g</span></span>
              </div>
              <div className="h-2 bg-secondary">
                <div className="h-2 bg-primary transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
        {regularMeals.length > 0 && (
          <div className="flex justify-between text-sm">
            <span>🥬 야채 먹은 끼니</span>
            <span className="tabular-nums"><b className={vegMeals > 0 ? "text-primary" : ""}>{vegMeals}끼</b><span className="text-muted-foreground"> / {regularMeals.length}끼</span></span>
          </div>
        )}
      </div>
      {intake.data?.line && (
        <p className={cn("mt-4 text-[11px] font-semibold leading-snug rounded-lg px-2.5 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis",
          intake.data.level === "low" ? "bg-rose-500/15 text-rose-300 border border-rose-400/50"
            : intake.data.level === "high" ? "bg-amber-500/10 text-amber-200 border border-amber-400/40"
            : "bg-primary/10 text-primary border border-primary/30")}>
          {intake.data.line}
        </p>
      )}
      <p className="mt-3 text-[11px] text-muted-foreground">
        {intake.data?.targets ? "내 키·몸무게·나이·활동량과 오늘 운동으로 계산한 권장량이에요." : "기본 권장 기준이에요."}{" "}
        <button type="button" onClick={() => setShowBasis(!showBasis)} className="underline">근거 보기</button>
      </p>
      {showBasis && (
        <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed">
          보건복지부·한국영양학회 「한국인 영양소 섭취기준」의 에너지필요추정량 공식(성별·나이·키·몸무게·신체활동)으로 하루 필요량을 구하고, 운동은 국제 신체활동 기준표(Compendium of Physical Activities)로 더했어요. 탄수화물 약 55%, 지방 25%, 단백질은 몸무게 1kg당 1.2g으로 나눴어요. 공식으로 계산한 참고 안내이며, 질환·임신·복용 약이 있으면 의사·전문가 지침이 우선이에요.
        </p>
      )}
    </div>
  );
}

function NutrientInput({ label, suffix, value, onChange }: { label: string; suffix: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <Label className="editorial-eyebrow text-muted-foreground mb-1 block">{label}</Label>
      <div className="flex items-baseline border-b border-foreground/30 focus-within:border-foreground transition-colors">
        <Input
          type="number"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0"
          className="rounded-none border-0 px-0 number-display text-2xl h-10 focus-visible:ring-0"
        />
        <span className="text-xs text-muted-foreground ml-1">{suffix}</span>
      </div>
    </div>
  );
}

function FeedbackPill({ item }: { item: FeedbackItem }) {
  const styles =
    item.tone === "warning"
      ? "border-l-2 border-destructive/60 bg-destructive/5"
      : item.tone === "praise"
      ? "border-l-2 border-accent bg-accent/5"
      : "border-l-2 border-foreground/30 bg-secondary/40";
  return (
    <div className={cn("py-2 px-3 font-serif text-sm leading-relaxed", styles)}>
      {item.text}
    </div>
  );
}

function MealCard({ meal, onChange }: { meal: MealRow; onChange: () => void }) {
  const cat = CATEGORIES.find(c => c.value === meal.category);
  const del = trpc.meals.delete.useMutation({
    onSuccess: () => { onChange(); toast.success("삭제되었습니다"); },
  });
  const regen = trpc.meals.regenerateAiComment.useMutation({
    onSuccess: () => { onChange(); toast.success("AI 코멘트가 갱신되었습니다"); },
    onError: () => toast.error("AI 코멘트 생성에 실패했습니다"),
  });

  return (
    <div className="border hairline p-6">
      <div className="flex items-start justify-between mb-4">
        <div>
          <div className="editorial-eyebrow text-muted-foreground">{cat?.caption}</div>
          <h3 className="editorial-h2 text-2xl mt-1">{cat?.label}</h3>
        </div>
        <button onClick={async () => { if (await askConfirm("이 식단 기록을 삭제할까요? 삭제하면 되돌릴 수 없어요.")) del.mutate({ id: meal.id }); }} className="text-muted-foreground hover:text-destructive">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {meal.description && (
        <p className="font-serif italic text-foreground mb-4">{meal.description}</p>
      )}

      {meal.photos.length > 0 && (
        <div className="grid grid-cols-4 gap-2 mb-4">
          {meal.photos.map(p => (
            <img key={p.id} src={p.url} alt="" className="w-full aspect-square object-cover border hairline" />
          ))}
        </div>
      )}

      <div className="mb-4">
        <CopyShareButton kind="meal" id={meal.id} label="식단" sections={[
          { label: "먹은 음식", value: meal.description || (meal.category === "smoothie" ? "스무디" : "건강한 한 끼") },
          { label: "영양소", value: `탄 ${meal.carbsG}g · 단 ${meal.proteinG}g · 지 ${meal.fatG}g${meal.category !== "smoothie" && meal.vegetableG > 0 ? " · 🥬야채 먹음" : ""}` },
        ]} />
      </div>
      <div className="grid grid-cols-5 gap-2 mb-4 text-center">
        <NutrientStat label="탄" value={meal.carbsG} unit="g" />
        <NutrientStat label="단" value={meal.proteinG} unit="g" />
        <NutrientStat label="지" value={meal.fatG} unit="g" />
        <NutrientStat label="야채" value={meal.vegetableG > 0 ? "🥬" : "–"} unit="" />
        <NutrientStat label="물" value={meal.waterMl} unit="ml" />
      </div>

      <div className="border-t hairline pt-4">
        <div className="flex items-center justify-between mb-2">
          <div className="editorial-eyebrow text-muted-foreground flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            AI COMMENT
          </div>
          <button
            onClick={() => regen.mutate({ mealId: meal.id })}
            disabled={regen.isPending}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            {regen.isPending ? "생성 중…" : "다시 받기"}
          </button>
        </div>
        {meal.aiComment ? (
          <div className="font-serif text-sm leading-relaxed prose-sm">
            <Streamdown>{meal.aiComment}</Streamdown>
          </div>
        ) : (
          <div className="font-serif italic text-muted-foreground text-sm">
            잠시 후 AI 코멘트가 도착합니다…
          </div>
        )}
      </div>
    </div>
  );
}

function NutrientStat({ label, value, unit }: { label: string; value: number | string; unit: string }) {
  return (
    <div>
      <div className="editorial-eyebrow text-muted-foreground">{label}</div>
      <div className="number-display text-lg">{value}<span className="text-xs text-muted-foreground ml-0.5">{unit}</span></div>
    </div>
  );
}

/* ----------------- Exercise Section ----------------- */
type ExRow = {
  id: number;
  kind: string;
  durationMin: number;
  intensity: "low" | "medium" | "high";
  note: string | null;
};

const INTENSITY_OPTS = [
  { value: "low", label: "낮음" },
  { value: "medium", label: "보통" },
  { value: "high", label: "높음" },
] as const;

/** 운동 기록 (2026-11-21 새로): 종류 목록 · 종류별 칸 · 워치 캡처 자동 채우기 · 운동 느낌(편안/적당/숨이 턱끝까지 + 땀 폭발) · 종합 코멘트 */
const FEEL_OPTS = [
  { v: "easy", emoji: "😌", label: "편안해요", hint: "말하면서 할 수 있음" },
  { v: "ok", emoji: "🙂", label: "적당해요", hint: "숨이 조금 참" },
  { v: "max", emoji: "🔥", label: "숨이 턱끝까지", hint: "말하기 힘들 만큼" },
] as const;
const numOrNull = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) && n > 0 ? n : null; };
function paceToSec(s: string): number | null {
  const m = s.trim().match(/^(\d{1,2})\D+(\d{1,2})/); if (m) return parseInt(m[1]) * 60 + parseInt(m[2]);
  const n = parseFloat(s); return Number.isFinite(n) && n > 0 ? Math.round(n * 60) : null;
}
const secToPace = (s?: number | null) => (s ? `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}"` : "");

function ExerciseSection({ date, exercises, exerciseCount, userName, onChange, onBrag }: { date: string; exercises: ExRow[]; exerciseCount?: number; userName?: string; onChange: () => void; onBrag?: BragFn }) {
  const isBragged = useBraggedOn(date);
  const [openId, setOpenId] = useState<number | null>(null);
  const sports = trpc.wellness.sports.useQuery(undefined, { staleTime: Infinity });
  const [sport, setSport] = useState("walk");
  const [minutes, setMinutes] = useState("");
  const [km, setKm] = useState("");
  const [pace, setPace] = useState("");
  const [speed, setSpeed] = useState("");
  const [steps, setSteps] = useState("");
  const [hr, setHr] = useState("");
  const [laps, setLaps] = useState("");
  const [kcal, setKcal] = useState("");
  const [feel, setFeel] = useState<"easy" | "ok" | "max">("ok");
  const [sweat, setSweat] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [lastComment, setLastComment] = useState<{ text: string; warn: boolean } | null>(null);
  const [analyzedEx, setAnalyzedEx] = useState(false);
  const [adding, setAdding] = useState(false);
  const exFileRef = useRef<HTMLInputElement>(null);
  const kind = sports.data?.find(s => s.id === sport)?.kind ?? "time";
  const details = trpc.wellness.exerciseDetails.useQuery({ ids: exercises.map(x => x.id) }, { enabled: exercises.length > 0 });

  const reset = () => { setAnalyzedEx(false); setMinutes(""); setKm(""); setPace(""); setSpeed(""); setSteps(""); setHr(""); setLaps(""); setKcal(""); setFeel("ok"); setSweat(false); setPhoto(null); if (exFileRef.current) exFileRef.current.value = ""; };
  const create = trpc.wellness.createExercise.useMutation({
    onSuccess: (r) => {
      setLastComment({ text: r.comment, warn: r.warn }); setAdding(false);
      reset(); onChange();
    },
    onError: (e) => toast.error(e.message),
  });
  const analyze = trpc.wellness.analyzeWorkout.useMutation({
    onSuccess: (r) => {
      setSport(r.sport);
      if (r.minutes) setMinutes(String(r.minutes)); if (r.distanceKm) setKm(String(r.distanceKm)); if (r.paceSec) setPace(secToPace(r.paceSec));
      if (r.speedKmh) setSpeed(String(r.speedKmh)); if (r.steps) setSteps(String(r.steps)); if (r.avgHr) setHr(String(r.avgHr));
      if (r.laps) setLaps(String(r.laps)); if (r.kcal) setKcal(String(r.kcal));
      setAnalyzedEx(true);
      setAnalyzedEx(true);
      toast.success("캡처에서 숫자를 읽어 채웠어요. 맞는지 확인해 주세요.");
    },
    onError: (e) => toast.error(e.message),
  });
  const del = trpc.exercises.delete.useMutation({ onSuccess: () => { onChange(); toast.success("삭제되었습니다"); }, onError: (e) => toast.error(e.message) });

  const handleExPhoto = (file: File) => {
    if (!file.type.startsWith("image/")) { toast.error("이미지 파일만 업로드할 수 있어요."); return; }
    void shrinkFile(file).then(setPhoto); // 2026-11-22: 줄여서 저장
  };
  const submit = () => {
    const m = parseInt(minutes);
    if (!m) { toast.error("운동한 시간(분)을 입력해 주세요"); return; }
    if (!photo) { toast.error("운동 사진(또는 워치 캡처)을 1장 올려 주세요"); return; }
    // 누른 순간 바로 카톡 공유창 (저장·코멘트는 뒤에서)
    const sportName = sports.data?.find(s => s.id === sport)?.name ?? "운동";
    const feelLabel = FEEL_OPTS.find(o => o.v === feel)?.label ?? "";
    onBrag?.({
      item: "exercise", label: "운동", emoji: "💪", photo,
      feedback: [sportName, km ? `${km}${kind === "swim" ? "m" : "km"}` : null, `${m}분`, kind === "distance" && pace ? `페이스 ${pace}` : null, feelLabel, sweat ? "땀 폭발 💦" : null].filter(Boolean).join(" · "),
      // 2026-11-25 해이: 이번 인증 한 줄 + 오늘 총 누적 한 줄
      shareSections: [
        { label: "운동 기록", value: [sportName, km ? `${km}${kind === "swim" ? "m" : "km"}` : null, `${m}분`, feelLabel, sweat ? "땀 폭발 💦" : null].filter(Boolean).join(" · ") },
        { label: "오늘 총 운동", value: `${exercises.reduce((a, e) => a + (e.durationMin || 0), 0) + m}분 (${exercises.length + 1}번째)` },
      ],
    });
    create.mutate({
      recordedDate: date, sport, minutes: m, feel, sweat, photoBase64: photo,
      distanceKm: kind === "swim" ? (numOrNull(km) ? numOrNull(km)! / 1000 : null) : numOrNull(km),
      paceSec: kind === "distance" ? paceToSec(pace) : null,
      speedKmh: kind === "cycle" ? numOrNull(speed) : null,
      steps: kind === "distance" && numOrNull(steps) ? Math.round(numOrNull(steps)!) : null,
      avgHr: numOrNull(hr) ? Math.round(numOrNull(hr)!) : null,
      laps: kind === "swim" && numOrNull(laps) ? Math.round(numOrNull(laps)!) : null,
      kcalWatch: numOrNull(kcal) ? Math.round(numOrNull(kcal)!) : null,
    });
  };
  const field = (label: string, v: string, set: (s: string) => void, ph: string, mode: "numeric" | "decimal" | "text" = "decimal") => (
    <label className="text-[11px] text-muted-foreground">{label}
      <input inputMode={mode} value={v} onChange={e => set(e.target.value)} placeholder={ph} className="mt-0.5 w-full h-10 rounded-lg border border-border bg-transparent px-2 text-sm text-foreground" />
    </label>
  );

  const opened = exercises.find(x => x.id === openId) as (ExRow & { photoUrl?: string | null }) | undefined;
  const openedD = (details.data ?? []).find((d: any) => Number(d.exerciseId) === openId) as any;
  return (
    <div className="space-y-3">
      <SectionTitle>{userName ? `${userName} 운동 기록` : "운동 기록"}</SectionTitle>
      {!adding && <AddButton label="운동 기록 추가" onClick={() => setAdding(true)} count={exerciseCount} />}
      {adding && (<div className="space-y-3 rounded-xl border border-border p-4">

      {/* 1. 사진 · 워치 캡처 */}
      <div className="flex items-center gap-3">
        {photo ? (
          <div className="relative w-16 h-16 rounded-lg border border-border overflow-hidden shrink-0">
            <img src={photo} alt="운동 사진" className="w-full h-full object-cover" />
            <button type="button" onClick={() => { setPhoto(null); if (exFileRef.current) exFileRef.current.value = ""; }} className="absolute top-0.5 right-0.5 bg-background/80 rounded-full p-0.5"><X className="h-3 w-3" /></button>
          </div>
        ) : (
          <label className={cn("w-16 h-16 rounded-lg border border-primary/70 hover:bg-primary/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors", !photo && "nudge")}>
            <input ref={exFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleExPhoto(e.target.files[0])} />
            <AlbumIcon />
          </label>
        )}
        {!photo && <ShootBox onFile={handleExPhoto} />}
        <div className="flex-1 min-w-0">
          <div className="text-[11px] text-muted-foreground">운동 사진 또는 워치 기록 캡처 (필수)</div>
          <button type="button" disabled={!photo || analyze.isPending} onClick={() => photo && analyze.mutate({ photoBase64: photo })}
            className={cn("mt-1 inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-primary text-primary text-sm disabled:opacity-40", photo && !analyzedEx && !analyze.isPending && "nudge")}>
            {analyze.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} 캡처로 자동 채우기
          </button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground leading-snug">워치·운동 앱 기록 화면을 캡처해 올리고 누르면 숫자가 채워져요. <b className="text-primary">AI 인식은 오류가 있을 수 있어요.</b> 워치가 없으면 직접 적어도 돼요. <b className="text-foreground">직접 기입이 가장 정확해요.</b></p>

      {/* 2. 운동 종류 */}
      <Select value={sport} onValueChange={setSport}>
        <SelectTrigger className="rounded-lg h-11"><SelectValue placeholder="운동 종류" /></SelectTrigger>
        <SelectContent>{(sports.data ?? []).map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
      </Select>

      {/* 3. 종류별 칸 */}
      <div className="grid grid-cols-3 gap-2">
        {field("시간(분)*", minutes, setMinutes, "30", "numeric")}
        {kind === "distance" && <>{field("거리(km)", km, setKm, "5.2")}{field("평균 페이스", pace, setPace, "6'30\"", "text")}{field("걸음 수", steps, setSteps, "6500", "numeric")}</>}
        {kind === "cycle" && <>{field("거리(km)", km, setKm, "15")}{field("평균 속도(km/h)", speed, setSpeed, "18")}</>}
        {kind === "swim" && <>{field("거리(m)", km, setKm, "1000", "numeric")}{field("바퀴 수", laps, setLaps, "40", "numeric")}</>}
        {field("평균 심박수", hr, setHr, "135", "numeric")}
        {field("워치 칼로리(참고)", kcal, setKcal, "선택", "numeric")}
      </div>

      {/* 4. 운동 느낌 */}
      <div>
        <div className="text-[11px] text-muted-foreground mb-1">오늘 운동 느낌 (위 셋 중 하나 + 땀 폭발은 같이 눌러도 돼요)</div>
        <div className="grid grid-cols-4 gap-1.5">
          {FEEL_OPTS.map(o => (
            <button key={o.v} type="button" onClick={() => setFeel(o.v)}
              className={cn("rounded-lg border px-1 py-2 text-[11px] leading-tight", feel === o.v ? "border-primary bg-primary/15 text-primary font-semibold" : "border-border text-muted-foreground")}>
              <div className="text-base">{o.emoji}</div>{o.label}
            </button>
          ))}
          <button type="button" onClick={() => setSweat(!sweat)}
            className={cn("rounded-lg border px-1 py-2 text-[11px] leading-tight", sweat ? "border-sky-400 bg-sky-400/15 text-sky-300 font-semibold" : "border-border text-muted-foreground")}>
            <div className="text-base">💦</div>땀 폭발
          </button>
        </div>
      </div>

      <div className={ACTIONS_ROW}>
        <Button variant="ghost" onClick={() => { setAdding(false); reset(); }} className={CANCEL_BTN}>취소</Button>
        <Button onClick={submit} disabled={create.isPending} className={cn(BRAG_BTN, !!photo && !!minutes && !create.isPending && "nudge")}>
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "자랑하기"}
        </Button>
      </div>
      </div>)}
      {lastComment && (
        <p className={cn("text-sm rounded-lg px-3 py-2", lastComment.warn ? "bg-rose-500/15 text-rose-300 border border-rose-400/50" : "bg-primary/10 text-primary border border-primary/30")}>{lastComment.text}</p>
      )}

      <Medals items={(() => { let k = 0; return exercises.map(x => isBragged("exercise", x.id)
        ? { id: x.id, label: `${++k}회`, sub: `${x.durationMin}분` }
        : { id: x.id, label: offLabel(date), sub: `${x.durationMin}분`, off: true }); })()} onOpen={setOpenId} />
      <Popup open={!!opened} onClose={() => setOpenId(null)}>
        {opened && (
          <div className="space-y-3">
            {opened.photoUrl && <img src={opened.photoUrl} alt="" className="w-full rounded-xl object-cover max-h-[60vh]" />}
            <div className="text-lg font-semibold">{opened.kind}</div>
            <div className="text-sm text-muted-foreground">
              {[`${opened.durationMin}분`, openedD?.distanceKm ? `${Number(openedD.distanceKm)}km` : null, openedD?.paceSec ? `페이스 ${secToPace(Number(openedD.paceSec))}` : null,
                openedD?.avgHr ? `심박 ${openedD.avgHr}` : null, openedD ? FEEL_OPTS.find(f => f.v === openedD.feel)?.label : INTENSITY_OPTS.find(o => o.value === opened.intensity)?.label,
                openedD && Number(openedD.sweat) ? "땀 폭발" : null].filter(Boolean).join(" · ")}
            </div>
            {openedD?.comment && <div className="text-sm">{openedD.comment}</div>}
            {opened.note && <div className="text-sm">{opened.note}</div>}
            <CopyShareButton kind="exercise" id={opened.id} label="운동" sections={[{ label: "운동 기록", value: [opened.kind, `${opened.durationMin}분`, openedD?.distanceKm ? `${Number(openedD.distanceKm)}km` : null].filter(Boolean).join(" · ") }]} />
            <Button variant="outline" onClick={async () => { if (!(await askConfirm("이 기록을 삭제할까요? 삭제하면 되돌릴 수 없어요."))) return; del.mutate({ id: opened.id }); setOpenId(null); }} className="rounded-full text-destructive border-destructive/50">
              <Trash2 className="h-4 w-4 mr-1" /> 삭제
            </Button>
          </div>
        )}
      </Popup>
    </div>
  );
}
/* ----------------- Sleep Section ----------------- */

type SleepStatus = "danger" | "warning" | "good" | "over" | "neutral";

function computeSleepMin(bH: number, bM: number, wH: number, wM: number): number {
  const bed = bH * 60 + bM;
  const wake = wH * 60 + wM;
  if (bed === wake) return 0;
  if (bed > wake) return 24 * 60 - bed + wake;
  return wake - bed;
}

function evaluateSleepClient(bH: number, bM: number, wH: number, wM: number): { durationMinutes: number; status: SleepStatus; message: string } {
  const dur = computeSleepMin(bH, bM, wH, wM);
  // 2026-11-24 해이: '반쪽짜리' 문구는 잠이 모자란 사람(6시간 미만)에게만. 잘 잔 사람은 칭찬 (늦게 잔 것만으로는 경고 안 함)
  if (dur < 360) {
    return { durationMinutes: dur, status: "danger", message: "운동과 식단을 아무리 열심히 해도 수면이 부족하면 반쪽짜리에요" };
  }
  if (dur < 420) {
    return { durationMinutes: dur, status: "warning", message: "조금 더 자면 컨디션이 훨씬 좋아질 거예요" };
  }
  if (dur <= 540) {
    return { durationMinutes: dur, status: "good", message: "푹 잤어요! 100점이에요 💚" };
  }
  return { durationMinutes: dur, status: "over", message: "푹 쉬었어요! 7~8시간이 가장 이상적이에요" };
}

const HOUR_VALUES = Array.from({ length: 24 }, (_, i) => i);
// 취침 시각 전용 휠: 18시부터 다음 날 새벽 6시까지 자연스럽게 이어지도록 정렬
// (저녁 → 밤 → 자정 → 새벽 흐름; 6 ~ 17시는 뒤쪽으로 밀어 회전 가능하게 유지)
const BED_HOUR_VALUES = [
  18, 19, 20, 21, 22, 23,
  0, 1, 2, 3, 4, 5, 6,
  7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
];
const MINUTE_VALUES = Array.from({ length: 6 }, (_, i) => i * 10);
const SLEEP_BED_CHOICES = [21, 22, 23, 0, 1, 2]; // 이른·늦은 시각은 − / + 로
/** 수면 시각 고르기 (2026-11-24 해이): 큰 시각 + − / + 10분씩 + 빠른 시간 버튼(누르면 정각) */
function TimePickRow({ label, h, m, hours, onChange }: { label: string; h: number; m: number; hours: number[]; onChange: (h: number, m: number) => void }) {
  const step = (d: number) => { const t = ((h * 60 + m + d) % 1440 + 1440) % 1440; onChange(Math.floor(t / 60), t % 60); };
  const period = h < 5 ? "새벽" : h < 12 ? "아침" : h < 18 ? "낮" : "밤";
  const hh = h === 0 ? 12 : h > 12 ? h - 12 : h;
  const chip = (x: number) => `${x === 0 ? 12 : x > 12 ? x - 12 : x}시`;
  return (
    <div className="mb-3 rounded-2xl border border-border bg-background/40 p-3">
      <div className="text-sm font-bold text-primary mb-2">{label}</div>
      <div className="flex items-center justify-center gap-3">
        <button type="button" aria-label={`${label} 10분 빠르게`} onClick={() => step(-10)}
          className="pm-orb">−</button>
        <div className="text-3xl font-black tabular-nums whitespace-nowrap px-1">{period} {hh}:{String(m).padStart(2, "0")}</div>
        <button type="button" aria-label={`${label} 10분 늦게`} onClick={() => step(10)}
          className="pm-orb">+</button>
      </div>
      <div className="text-center text-[11px] text-muted-foreground mt-1">− / + 누를 때마다 10분씩</div>
      <div className="grid gap-1.5 mt-3" style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}>
        {hours.map(x => (
          <button key={x} type="button" onClick={() => onChange(x, 0)}
            className={cn("rounded-lg py-2 text-xs tabular-nums border transition-colors",
              h === x ? "glass-fill font-semibold" : "border-border text-muted-foreground")}>{chip(x)}</button>
        ))}
      </div>
    </div>
  );
}
const SLEEP_WAKE_CHOICES = [5, 6, 7, 8, 9, 10]; // 2026-11-24 해이 확정
function fmtHM(h: number, m: number): string { return `${fmtClock(h)}${m ? ` ${m}분` : ""}`; }
/** 수면 카톡 글 (2026-11-24 해이): 취침 / 기상 / 총 수면 시간 / 한 줄 — 한 줄씩 */
function sleepShareSections(bH: number, bM: number, wH: number, wM: number) {
  const ev = evaluateSleepClient(bH, bM, wH, wM);
  const d = ev.durationMinutes;
  return [
    { label: "취침", value: fmtHM(bH, bM) },
    { label: "기상", value: fmtHM(wH, wM) },
    { label: "총 수면 시간", value: `${Math.floor(d / 60)}시간${d % 60 ? ` ${d % 60}분` : ""}` },
    { label: "한 줄", value: ev.message.replace("반쪽짜리에요", "반쪽짜리예요") },
  ];
}
function fmtClock(h: number): string {
  if (h === 0) return "밤 12시";
  if (h < 12) return `${h <= 5 ? "새벽" : "아침"} ${h}시`;
  return `밤 ${h - 12}시`;
}

function WheelPicker({
  values,
  value,
  onChange,
  format,
}: {
  values: number[];
  value: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const itemHeight = 40;
  const idx = Math.max(0, values.indexOf(value));

  // Sync external value -> scroll position via effect (no render-time mutation)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const target = idx * itemHeight;
    if (Math.abs(el.scrollTop - target) > 2) {
      el.scrollTop = target;
    }
  }, [idx]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const newIdx = Math.round(el.scrollTop / itemHeight);
    const clamped = Math.max(0, Math.min(values.length - 1, newIdx));
    const v = values[clamped];
    if (v !== value) {
      onChange(v);
    }
  };

  return (
    <div className="relative w-20 h-[120px] overflow-hidden border hairline bg-card/30">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="absolute inset-0 overflow-y-scroll snap-y snap-mandatory scrollbar-hide"
        style={{ paddingTop: itemHeight, paddingBottom: itemHeight }}
      >
        {values.map((v) => (
          <div
            key={v}
            onClick={() => onChange(v)}
            className={cn(
              "flex items-center justify-center snap-center cursor-pointer select-none number-display tabular-nums transition-colors",
              v === value ? "text-foreground text-xl" : "text-muted-foreground/60 text-base",
            )}
            style={{ height: itemHeight }}
          >
            {format(v)}
          </div>
        ))}
      </div>
      {/* center indicator lines */}
      <div className="pointer-events-none absolute left-2 right-2 top-1/2 -translate-y-1/2 h-10 border-y border-foreground/40" />
    </div>
  );
}

function SleepSection({ date, sleepCount, onBrag }: { date: string; sleepCount?: number; onBrag?: BragFn }) {
  const isBragged = useBraggedOn(date);
  const [wakePhoto, setWakePhoto] = useState<string | null>(null);
  const [wakeMl, setWakeMl] = useState<number | null>(null); // 2026-11-24: 기상 물 한 잔 → 물 기록에도 자동으로
  const wakeRef = useRef<HTMLInputElement>(null);
  const addWater = trpc.waters.multiCreate.useMutation({
    onSuccess: () => { utils.waters.byDate.invalidate(); utils.rounds.myCounts.invalidate(); utils.seasons.myProgress.invalidate(); },
    onError: () => toast.error("물 기록은 안 들어갔어요. 물 칸에서 한 번 더 올려 주세요."),
  });
  const utils = trpc.useUtils();
  const todaySleep = trpc.sleep.byDate.useQuery({ date });
  const sleepHistory = trpc.sleep.list.useQuery({ since: undefined } as any);

  const [bedHour, setBedHour] = useState<number>(23);
  const [bedMinute, setBedMinute] = useState<number>(0);
  const [wakeHour, setWakeHour] = useState<number>(7);
  const [wakeMinute, setWakeMinute] = useState<number>(0);

  // 기존 기록 있으면 최초 1회만 입력값을 동기화한다 (render-phase setState 회피)
  const initRef = useRef<string | null>(null);
  useEffect(() => {
    if (todaySleep.isLoading || initRef.current === date) return;
    initRef.current = date;
    setBedHour(todaySleep.data?.bedHour ?? 23);
    setBedMinute(todaySleep.data?.bedMinute ?? 0);
    setWakeHour(todaySleep.data?.wakeHour ?? 7);
    setWakeMinute(todaySleep.data?.wakeMinute ?? 0);
  }, [todaySleep.data, todaySleep.isLoading, date]);

  const evalResult = useMemo(
    () => evaluateSleepClient(bedHour, bedMinute, wakeHour, wakeMinute),
    [bedHour, bedMinute, wakeHour, wakeMinute],
  );

  const upsertSleep = trpc.sleep.upsert.useMutation({
    onSuccess: () => {
      utils.sleep.byDate.invalidate();
      utils.sleep.list.invalidate();
      utils.seasons.myProgress.invalidate();
      utils.happy.yearProgress.invalidate(); utils.rounds.myCounts.invalidate();
      setWakePhoto(null); setWakeMl(null); if (wakeRef.current) wakeRef.current.value = "";
    },
    onError: () => toast.error("저장이 안 됐어요. 기록이 남지 않았으니 다시 눌러 주세요."),
  });

  const handleSave = () => {
    if (!wakePhoto) { toast.error("아침 따뜻한 물 한 잔 사진을 올려 주세요"); return; }
    const firstToday = !todaySleep.data; // 오늘 처음 인증할 때만 물 기록에 더한다 (고칠 때 두 번 안 들어가게)
    if (firstToday && wakeMl == null) { toast.error("물 한 잔이 몇 ml였는지 골라 주세요"); return; }
    // 누른 순간 바로 카톡 공유창 (오늘 이미 기록이 있으면 번호는 그대로)
    const d = computeSleepMin(bedHour, bedMinute, wakeHour, wakeMinute);
    onBrag?.({ item: "wake", label: "기상", emoji: "☀️", photo: wakePhoto, add: todaySleep.data ? 0 : 1,
      shareSections: sleepShareSections(bedHour, bedMinute, wakeHour, wakeMinute),
      feedback: `${fmtHM(bedHour, bedMinute)} 취침 · ${fmtHM(wakeHour, wakeMinute)} 기상 · ${Math.floor(d / 60)}시간${d % 60 ? ` ${d % 60}분` : ""} · ${evalResult.message}` });
    upsertSleep.mutate({
      photoBase64: wakePhoto,
      recordedDate: date,
      bedHour,
      bedMinute,
      wakeHour,
      wakeMinute,
    });
    if (firstToday && wakeMl != null) addWater.mutate({ recordedDate: date, volumeMl: wakeMl, photoBase64: [wakePhoto] });
  };

  // 2026-11-23: 수면도 다른 칸처럼 '1회' 동그라미 → 누르면 기상 사진·시간 (지난 날짜도)
  const [sleepOpen, setSleepOpen] = useState(false);
  const fmtH = (v: number) => v.toString().padStart(2, "0");
  const fmtM = (v: number) => v.toString().padStart(2, "0");
  const fmtBedH = (v: number) => {
    const padded = v.toString().padStart(2, "0");
    if (v >= 0 && v <= 5) return `${padded}새`; // 새벽
    return padded;
  };
  const hours = Math.floor(evalResult.durationMinutes / 60);
  const mins = evalResult.durationMinutes % 60;

  // Recent 7 days history mini chart bars
  const recent = (sleepHistory.data ?? []).slice(-7);

  const short = (h: number) => (h === 0 ? "12시" : `${h > 12 ? h - 12 : h}시`);
  const dotColor = (dur: number) => dur < 300 ? "bg-rose-400" : dur < 420 ? "bg-amber-400" : dur <= 510 ? "bg-primary" : "bg-purple-400";
  return (
    <section className="relative mb-4 rounded-2xl bg-card border border-border p-5 md:p-7">
      <div className="mb-3">
        <div className="flex items-center justify-between gap-3"><div className="flex-1">
        <SectionTitle extra={recent.length > 0 ? (
          <div className="flex items-center gap-1 mt-1" title="최근 7일">
            <span className="text-[10px] text-muted-foreground mr-1">최근 7일</span>
            {recent.map(s => <span key={s.id} className={cn("w-2 h-2 rounded-full", dotColor(s.durationMinutes))} />)}
          </div>
        ) : undefined}>수면 기록</SectionTitle></div><div className="relative w-12 h-12 mr-1"><CountBox n={sleepCount} /></div></div>
      </div>
      {/* 오늘 이미 인증했으면 몇 시~몇 시 잤는지 (2026-11-21) */}
      {todaySleep.data && (() => { const sd = todaySleep.data; const m = sd.durationMinutes ?? 0; const hm = (h: number, mi: number) => `${short(h)}${mi ? ` ${mi}분` : ""}`; return (
        <div className="mb-3 rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary">
          ✓ 인증 완료 · {hm(sd.bedHour, sd.bedMinute)} 취침 → {hm(sd.wakeHour, sd.wakeMinute)} 기상 · <b>{Math.floor(m / 60)}시간{m % 60 ? ` ${m % 60}분` : ""}</b>
        </div>); })()}
      {/* 2026-11-24 해이 확정: 크게 보이는 시각 + − / + (10분씩) + 아래 빠른 시간 버튼 */}
      <TimePickRow label="취침" h={bedHour} m={bedMinute} hours={SLEEP_BED_CHOICES}
        onChange={(h, m) => { setBedHour(h); setBedMinute(m); }} />
      <TimePickRow label="기상" h={wakeHour} m={wakeMinute} hours={SLEEP_WAKE_CHOICES}
        onChange={(h, m) => { setWakeHour(h); setWakeMinute(m); }} />
      {/* 기상 인증: 아침 따뜻한 물 한 잔 사진 (필수) */}
      <div className="flex items-center gap-2 mb-3">
        {wakePhoto ? (
          <div className="relative w-14 h-14 rounded-lg border border-border overflow-hidden">
            <img src={wakePhoto} alt="" className="w-full h-full object-cover" />
            <button type="button" onClick={() => { setWakePhoto(null); if (wakeRef.current) wakeRef.current.value = ""; }} className="absolute top-0.5 right-0.5 bg-background/80 rounded-full p-0.5"><X className="h-3 w-3" /></button>
          </div>
        ) : (
          <label className={cn("w-16 h-16 rounded-lg border border-primary/70 hover:bg-primary/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors", !wakePhoto && "nudge")}>
            <input ref={wakeRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const fl = e.target.files?.[0]; if (!fl) return; void shrinkFile(fl).then(setWakePhoto); }} />
            <AlbumIcon />
          </label>
        )}
        {!wakePhoto && <ShootBox onFile={fl => void shrinkFile(fl).then(setWakePhoto)} />}
        <span className="text-xs text-muted-foreground leading-relaxed">☀️ 기상 인증 · 아침을 깨우는<br /><b className="text-foreground">따뜻한 물 한 잔</b> 사진 (필수)</span>
      </div>
      {!todaySleep.data && (
        <div className="mb-3 space-y-1.5">
          <div className={cn("text-xs font-bold", wakeMl == null ? "text-amber-300" : "text-primary")}>
            {wakeMl == null ? "💧 이 물 몇 ml? 고르면 물 기록에도 1회 자동으로 들어가요" : `💧 물 기록에도 ${wakeMl}ml 1회 들어가요`}
          </div>
          <div className={cn("grid grid-cols-4 gap-1.5 rounded-lg", wakeMl == null && !!wakePhoto && "nudge")}>
            {WATER_VOLUME_OPTIONS.map(v => (
              <button key={v} type="button" onClick={() => setWakeMl(v)}
                className={cn("rounded-lg border py-2 text-xs tabular-nums whitespace-nowrap transition-colors",
                  wakeMl === v ? "glass-fill font-semibold" : "border-border text-muted-foreground")}>{v}ml</button>
            ))}
          </div>
        </div>
      )}
      {/* 결과 */}
      <div className="flex items-center gap-3 mb-3">
        <span className="text-lg font-semibold tabular-nums">{hours}시간{mins ? ` ${mins}분` : ""}</span>
        <span className={cn("text-xs flex-1",
          evalResult.status === "danger" ? "text-rose-300" : evalResult.status === "warning" ? "text-amber-300" : evalResult.status === "good" ? "text-primary" : "text-purple-300")}>
          {evalResult.message}
        </span>
      </div>
      <div className={cn(ACTIONS_ROW, "items-center")}>
        
        <Button onClick={handleSave} disabled={upsertSleep.isPending} className={cn(BRAG_BTN, !!wakePhoto && !upsertSleep.isPending && "nudge")}>
          {upsertSleep.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "자랑하기"}
        </Button>
      </div>
      {todaySleep.data && (() => { const sd = todaySleep.data as any; const m = sd.durationMinutes ?? 0; return (
        <div className="mt-3">
          <Medals items={[{ id: sd.id, label: isBragged("wake", sd.id) ? "1회" : offLabel(date), off: !isBragged("wake", sd.id), sub: `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}` }]} onOpen={() => setSleepOpen(true)} />
          <Popup open={sleepOpen} onClose={() => setSleepOpen(false)}>
            <div className="space-y-3">
              {sd.morningPhotoUrl
                ? <img src={sd.morningPhotoUrl} alt="기상 인증 사진" className="w-full rounded-xl object-cover max-h-[60vh]" />
                : <div className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">기상 사진이 없어요</div>}
              <div className="text-lg font-semibold">☀️ 기상 · {Math.floor(m / 60)}시간{m % 60 ? ` ${m % 60}분` : ""}</div>
              <div className="text-sm text-muted-foreground">
                {short(sd.bedHour)}{sd.bedMinute ? ` ${sd.bedMinute}분` : ""} 취침 → {short(sd.wakeHour)}{sd.wakeMinute ? ` ${sd.wakeMinute}분` : ""} 기상
              </div>
              <CopyShareButton kind="wake" id={sd.id} label="기상" sections={sleepShareSections(sd.bedHour, sd.bedMinute, sd.wakeHour, sd.wakeMinute)} />
              <p className="text-xs text-muted-foreground">고치려면 시간을 다시 고르고 사진을 올려 자랑하기를 누르면 이 기록이 바뀌어요.</p>
            </div>
          </Popup>
        </div>); })()}
    </section>
  );
}

/* ----------------- 공통: 자랑하기 형식 · 큰 횟수 배지 · 메달 · 팝업 (2026-11-20) ----------------- */
export type BragItem = "meal" | "smoothie" | "water" | "exercise" | "wake" | "weight";
export type BragFn = (p: { item: BragItem; label: string; emoji: string; photo?: string; feedback: string; add?: number; shareSections?: { label: string; value: string }[] }) => void;

function CountBadge({ n }: { n?: number | null }) {
  if (n == null) return null;
  return (
    <span className="inline-flex items-center justify-center min-w-[3rem] h-12 px-2 rounded-full border-2 border-primary text-primary text-xl font-bold tabular-nums shadow-[0_0_10px_var(--primary-glow,rgba(182,242,74,0.35))]">
      {n}회
    </span>
  );
}

/* ---- 오늘 칸 고르기: 수면·식단·물·운동·체중 (접힌 따잠마음운과 같은 유리 네모) + 전체 보기 (2026-11-21) ---- */
type TodayTab = "sleep" | "meal" | "water" | "exercise" | "weight" | "all";
function TodayTabs({ tab, setTab, sleepDone, sleepMin, mealN, waterMl, exN, weighDone, weighKg }: { tab: TodayTab; setTab: (v: TodayTab) => void; sleepDone: boolean; sleepMin?: number | null; mealN: number; waterMl: number; exN: number; weighDone: boolean; weighKg?: number | null }) {
  const items: Array<{ k: TodayTab; label: string; sub: string; done: boolean }> = [
    { k: "sleep", label: "수면", sub: sleepDone ? (sleepMin ? `${Math.floor(sleepMin / 60)}시간${sleepMin % 60 ? ` ${sleepMin % 60}분` : ""}` : "✓") : "–", done: sleepDone },
    { k: "meal", label: "식단", sub: mealN ? `${mealN}회` : "–", done: mealN > 0 },
    { k: "water", label: "물", sub: waterMl ? `${waterMl >= 1000 ? (waterMl / 1000).toFixed(1) + "L" : waterMl + "ml"}` : "–", done: waterMl > 0 },
    { k: "exercise", label: "운동", sub: exN ? `${exN}회` : "–", done: exN > 0 },
    { k: "weight", label: "체중", sub: weighDone ? (weighKg != null ? `${weighKg}kg` : "✓") : "–", done: weighDone },
  ];
  return (
    <section className="mb-4 rounded-2xl bg-card border border-border p-4">
      <div className="grid grid-cols-5 gap-1.5">
        {items.map(it => (
          <button key={it.k} type="button" onClick={() => setTab(it.k)}
            className={cn("rounded-xl border py-2 flex flex-col items-center justify-center leading-tight transition-colors",
              // 아직 안 한 칸은 회색 글씨·회색 테두리·배경 없음 → '안 했네'가 티 나게 (2026-11-21 해이 결정)
              tab === it.k ? "glass-fill" : it.done ? "border-primary/60 bg-primary/10 text-primary" : "border-white/15 bg-transparent text-muted-foreground")}>
            <span className="text-sm font-bold">{it.label}</span>
            <span className="text-[10px] mt-0.5 opacity-80 tabular-nums">{it.sub}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setTab(tab === "all" ? "sleep" : "all")} className="mt-2 w-full text-center text-xs text-muted-foreground">
        {tab === "all" ? "하나씩 보기 ▲" : "누르면 펼쳐져요 · 전체 보기 ▼"}
      </button>
    </section>
  );
}

/* ---- 모든 기록 칸 공통 틀 (2026-11-21): 제목(왼쪽) · 누적 모서리 탭(오른쪽 위) · 큰 '＋ 기록 추가' · [취소][자랑하기] 오른쪽 아래 · 오늘 메달 ---- */
const ACTIONS_ROW = "flex justify-end gap-2 pt-3 border-t border-border";
const CANCEL_BTN = "rounded-xl h-11 px-5";
const BRAG_BTN = "glass-btn h-11 px-7";
function SectionTitle({ children, extra }: { children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="min-h-[2rem] flex flex-col justify-center">
      <h2 className="text-lg md:text-xl font-semibold leading-tight">{children}</h2>
      {extra}
    </div>
  );
}
/** '＋ ○○ 기록 추가' — 아이폰 유리 버튼(E-1) + 오른쪽 끝 블랙 네온 '누적' 동그라미 (2026-11-21) */
function AddButton({ label, onClick, count }: { label: string; onClick: () => void; count?: number | null }) {
  return (
    <button type="button" onClick={onClick} className="glass-pill">
      <span className="gp-text"><Plus className="h-4 w-4" /> {label}</span>
      <span className="neon-orb"><small>누적</small><b>{count ?? "–"}회</b></span>
    </button>
  );
}
function CountBox({ n }: { n?: number | null }) {
  return (
    <span className="neon-orb" style={{ position: "relative", right: "auto", top: "auto", transform: "none" }}>
      <small>누적</small><b>{n ?? "–"}회</b>
    </span>
  );
}
/** 오늘 메달(1회·2회…, 날마다 새로 시작) — 누적은 모서리 탭으로 옮김 (2026-11-21) */
/**
 * 📋 카톡 글 복사 (2026-11-23 해이): 자랑하기 뒤 붙여넣기를 깜빡했거나 다른 걸 복사해 버렸을 때,
 * 기록을 눌러 이 버튼으로 같은 글(#해이식단_누적12 …)을 다시 복사한다.
 * 누적 번호는 팝업이 열릴 때 미리 받아 둔다 (아이폰은 누른 직후에만 복사를 허락해서)
 */
function CopyShareButton({ kind, id, label, sections }: { kind: "meal" | "water" | "exercise" | "wake" | "weight"; id: number; label: string; sections: { label: string; value: string }[] }) {
  const { user } = useAuth();
  const seq = trpc.rounds.seqOf.useQuery({ kind, id }, { staleTime: 60_000 });
  const copy = async () => {
    const text = shareTextOf({ emoji: "", title: label, lines: [], userName: user?.name ?? "", date: "", count: seq.data ?? undefined, itemLabel: label, shareSections: sections });
    try { await navigator.clipboard.writeText(text); toast.success("카톡 글을 복사했어요. 카톡 입력칸을 길게 눌러 붙여넣기 하세요.", { duration: 5000 }); }
    catch { toast.error("복사가 안 됐어요. 한 번 더 눌러 주세요."); }
  };
  return (
    <Button type="button" variant="outline" data-view-ok onClick={copy} disabled={seq.isLoading} className="w-full rounded-full border-primary/60 text-primary">
      {seq.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "📋 카톡 글 복사"}
    </Button>
  );
}

/** 📷 바로 찍기 (2026-11-23): 카메라를 바로 연다. 요즘 안드로이드 사진 선택 화면에는 카메라가 없어서 따로 둠. 옆 칸은 '앨범' */
function ShootBox({ onFile }: { onFile: (f: File) => void }) {
  // 2026-11-23: 앱 안 카메라(카드 사진 칸 비율 틀만 보이고 바깥은 검게) → 못 열면 휴대폰 기본 카메라
  const [cam, setCam] = useState(false);
  const nativeRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" onClick={() => (canUseInAppCamera() ? setCam(true) : nativeRef.current?.click())}
        className="w-16 h-16 rounded-lg border border-primary/70 bg-primary/10 hover:bg-primary/20 flex flex-col items-center justify-center cursor-pointer shrink-0 text-primary transition-colors">
        <Camera className="h-5 w-5" />
        <span className="text-[10px] font-bold mt-0.5 leading-none">바로 찍기</span>
      </button>
      <input ref={nativeRef} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) onFile(f); }} />
      {cam && <CropCamera onShot={onFile} onClose={() => setCam(false)} onFallback={() => nativeRef.current?.click()} />}
    </>
  );
}
function AlbumIcon() {
  return (<span className="flex flex-col items-center text-primary"><Images className="h-5 w-5" /><span className="text-[10px] font-bold mt-0.5 leading-none">앨범</span></span>);
}

/**
 * 2026-11-28 해이: 메달 색 — 자랑한 인증은 색(1회·2회… 번호도 자랑한 것만), 자랑 안 한 건 회색.
 * 회색도 눌러서 볼 수 있지만 누적엔 안 들어간다. 오늘은 '⏳ 자랑 전'(밤 12시까지 자랑 가능), 지난 날은 '자랑 안 함'
 */
function useBraggedOn(date: string) {
  const q = trpc.rounds.braggedOn.useQuery({ date });
  return (kind: "meal" | "water" | "exercise" | "wake", id: number) => (q.data ? q.data[kind].includes(id) : true);
}
// 2026-11-28 해이: 자랑 안 한 메달은 번호를 주지 않는다. 오늘은 '⏳ 자랑 전'(밤 12시까지 자랑 가능), 지난 날은 글자 없이 종류만(스무디·일반식…)
function offLabel(date: string) { return date === kstToday() ? "⏳ 자랑 전" : ""; }

function Medals({ items, onOpen, total }: { items: Array<{ id: number; label: string; sub?: string; off?: boolean }>; onOpen: (id: number) => void; total?: number }) {
  if (!items.length && total == null) return null;
  return (
    <div className="grid grid-cols-5 gap-2">
      {items.map(it => (
        <button key={it.id} type="button" data-view-ok onClick={() => onOpen(it.id)}
          className={cn("aspect-square rounded-full border flex flex-col items-center justify-center transition-colors",
            it.off ? "border-zinc-500/60 bg-zinc-500/10 text-zinc-400 hover:bg-zinc-500/20" : "border-primary/70 bg-primary/[0.07] text-primary hover:bg-primary/15")}>
          {it.label && <span className="text-sm font-bold leading-none">{it.label}</span>}
          {it.sub && <span className={it.label ? "text-[10px] text-muted-foreground mt-0.5 leading-none" : "text-sm font-bold leading-none"}>{it.sub}</span>}
        </button>
      ))}
      {total != null && (
        <div className="aspect-square rounded-full bg-primary text-primary-foreground flex flex-col items-center justify-center shadow-[0_0_12px_var(--primary-glow,rgba(182,242,74,0.45))]">
          <span className="text-[10px] font-semibold leading-none opacity-80">누적</span>
          <span className="text-lg font-black leading-tight tabular-nums">{total}회</span>
        </div>
      )}
    </div>
  );
}

function Popup({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] bg-black/70 flex items-end sm:items-center justify-center p-3" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-card border border-border p-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-end mb-1"><button type="button" data-view-ok onClick={onClose} className="text-muted-foreground"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

/* ----------------- 날짜 도우미 ----------------- */
function shiftDate(d: string, days: number): string {
  const [y, m, dd] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd + days));
  return t.toISOString().slice(0, 10);
}
function formatShortDate(d: string): string {
  const [y, m, dd] = d.split("-").map(Number);
  const w = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return `${m}/${dd}(${w})`;
}

/** 날짜 아래 두 줄 (2026-11-21): 윗줄 오늘의 명언(누가 했는지) · 아랫줄 어제 돌아보기 코멘트 — 꾸미기에서 켠 것만. 사주·운세는 뺐다 */
function DailyLines({ date }: { date: string }) {
  const prefs = loadDecor();
  const showQuote = prefs.quote !== false;
  const q = trpc.happy.dailyLines.useQuery(
    { date, fortune: false, coach: !!prefs.coach },
    { enabled: !!prefs.coach, staleTime: 6 * 3600_000, retry: false, refetchOnWindowFocus: false },
  );
  if (!showQuote && !prefs.coach) return null;
  const qt = quoteOf(date);
  return (
    // 시안 2 (2026-11-21): 테두리 없는 중간 회색 줄, 왼쪽 은은한 '명언'·'응원', 작은 글씨 2줄까지
    <div className="mb-4 space-y-1.5">
      {showQuote && (
        <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] px-3 py-2">
          <span className="shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-[9px] text-primary/70">명언</span>
          <p className="line-clamp-2 break-keep text-[10px] leading-relaxed text-muted-foreground">{qt.text.replace(/^[“"']|[”"']$/g, "")} <span className="whitespace-nowrap opacity-60">{qt.by}</span></p>
        </div>
      )}
      {prefs.coach && (q.isLoading || q.data?.coach) && (
        <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] px-3 py-2">
          <span className="shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-[9px] text-primary/70">응원</span>
          <p className="line-clamp-2 break-keep text-[10px] leading-relaxed text-foreground/80">{q.data?.coach ?? "어제 기록을 돌아보고 있어요…"}</p>
        </div>
      )}
    </div>
  );
}

function formatKoDate(d: string): string {
  const [y, m, dd] = d.split("-").map(Number);
  const w = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return `${m}월 ${dd}일 ${w}요일`;
}

/* ----------------- 따·잠·마·음·운 매일 체크 (2026-11-20) ----------------- */
function DailyChecklist({ date, autoSlept, autoCleanEat, autoExercised }: { date: string; autoSlept: boolean; autoCleanEat: boolean; autoExercised: boolean }) {
  const utils = trpc.useUtils();
  const note = trpc.happy.byDate.useQuery({ date });
  const [mood, setMood] = useState(0);
  const [warm, setWarm] = useState(false);
  const [slept, setSlept] = useState(false);
  const [cleanEat, setCleanEat] = useState(false);
  const [exercised, setExercised] = useState(false);
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (note.isLoading || loadedFor.current === date) return;
    loadedFor.current = date;
    const n = note.data;
    setMood(n?.mood ?? 0);
    setWarm(!!n?.warm); setSlept(!!n?.slept); setCleanEat(!!n?.cleanEat); setExercised(!!n?.exercised);
  }, [note.data, note.isLoading, date]);

  const save = trpc.happy.saveChecks.useMutation({
    onSuccess: () => { utils.happy.byDate.invalidate(); utils.happy.yearProgress.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const persist = (next: Partial<{ mood: number; warm: boolean; slept: boolean; cleanEat: boolean; exercised: boolean }>) => {
    const v = { mood, warm, slept, cleanEat, exercised, ...next };
    save.mutate({ date, ...v });
  };

  const rows: Array<{ key: string; head: string; label: string; checked: boolean; auto?: boolean; toggle?: () => void }> = [
    { key: "warm", head: "따", label: "어제 나는 몸을 따뜻하게 했어요", checked: warm, toggle: () => { setWarm(!warm); persist({ warm: !warm }); } },
    { key: "slept", head: "잠", label: "어제 나는 푹 잤어요", checked: slept, toggle: () => { setSlept(!slept); persist({ slept: !slept }); } },
    { key: "mind", head: "마", label: "마음 알아차리기 (어제 나의 기분)", checked: mood > 0 },
    { key: "eat", head: "음", label: "어제 나는 한 끼 이상 클린하게 먹었어요", checked: cleanEat, toggle: () => { setCleanEat(!cleanEat); persist({ cleanEat: !cleanEat }); } },
    { key: "move", head: "운", label: "어제 나는 운동을 했어요", checked: exercised, toggle: () => { setExercised(!exercised); persist({ exercised: !exercised }); } },
  ];
  const done = rows.filter(r => r.checked).length;
  // 2026-11-21: 다섯 개 + 지금 내 컨디션까지 다 체크하면 '뿅' 하고 짧게 접힘. 누르면 다시 펼쳐짐. 날마다 새로 시작
  const cond = trpc.wellness.condition.useQuery({ date });
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setExpanded(false); }, [date]);
  const allDone = done === 5 && !!cond.data;
  if (allDone && !expanded) {
    const co = CONDITION_OPTS.find(o => o.v === cond.data);
    return (
      <section className="mb-4 rounded-2xl bg-card border border-border p-5 md:p-6 cursor-pointer animate-in fade-in zoom-in-95 duration-300" onClick={() => setExpanded(true)}>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-lg md:text-xl font-semibold">어제의 따·잠·마·음·운</h2>
          <span className="text-sm tabular-nums text-primary font-bold">5 / 5 ✨</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {rows.map(r => <div key={r.key} className="glass-fill rounded-xl border text-center py-2 font-bold">{r.head}</div>)}
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">지금 내 컨디션 {co?.emoji} {co?.label} · 누르면 펼쳐져요 ▼</p>
      </section>
    );
  }

  return (
    <section className="mb-4 rounded-2xl bg-card border border-border p-5 md:p-6">
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="text-lg md:text-xl font-semibold">어제의 따·잠·마·음·운</h2>
        <span className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground tabular-nums"><b className="text-primary">{done}</b> / 5</span>
          {allDone && <button type="button" onClick={() => setExpanded(false)} className="text-xs text-muted-foreground underline">접기 ▲</button>}
        </span>
      </div>
      <ul className="divide-y divide-border">
        {rows.map(r => (
          <li key={r.key} className="py-2.5 flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={r.toggle}
              disabled={!r.toggle}
              className={cn(
                "w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors",
                r.checked ? "glass-fill" : "border-muted-foreground/50",
              )}
              aria-label={r.label}
            >
              {r.checked && <span className="text-sm font-bold leading-none">✓</span>}
            </button>
            <span className="w-6 text-primary font-bold">{r.head}</span>
            <span className={cn("text-sm", r.checked ? "text-foreground" : "text-muted-foreground")}>{r.label}</span>

            {r.key === "mind" && (
              <FourChoice
                value={mood}
                options={MOODS.map(m => ({ v: m.v, emoji: m.emoji, label: m.short }))}
                onPick={(v) => { setMood(v); persist({ mood: v }); }}
              />
            )}
          </li>
        ))}
      </ul>
      <ConditionCheck date={date} />
    </section>
  );
}

/** 컨디션 체크 (2026-11-21): 따잠마음운 아래, 마음 버튼과 같은 모양. 매일 체크, 점수엔 안 들어감 */
const CONDITION_OPTS = [
  { v: "best", emoji: "😆", label: "최상이에요" },
  { v: "ok", emoji: "🙂", label: "괜찮아요" },
  { v: "meh", emoji: "😐", label: "그저 그래요" },
  { v: "tired", emoji: "😩", label: "힘이 없어요" },
] as const;
function ConditionCheck({ date }: { date: string }) {
  const utils = trpc.useUtils();
  const q = trpc.wellness.condition.useQuery({ date });
  const set = trpc.wellness.setCondition.useMutation({
    onSuccess: () => utils.wellness.condition.invalidate({ date }),
    onError: (e) => toast.error(e.message),
  });
  const cur = set.isPending ? set.variables?.level : q.data;
  return (
    <div className="pt-3 mt-1 border-t border-border">
      <div className="text-sm font-semibold text-primary mb-2">지금 내 컨디션 체크 <span className="text-[11px] font-normal text-muted-foreground">지금 느껴지는 내 컨디션은</span></div>
      <FourChoice value={cur ?? null} options={CONDITION_OPTS.map(o => ({ v: o.v, emoji: o.emoji, label: o.label }))} onPick={(v) => set.mutate({ date, level: v as any })} />
    </div>
  );
}

/** 마음·컨디션 공통 버튼 (2026-11-21): 한 줄에 4개, 모두 같은 크기, 위 이모지 · 아래 글씨(줄바꿈 없이) */
function FourChoice<T extends string | number>({ value, options, onPick }: { value: T | null; options: Array<{ v: T; emoji: string; label: string }>; onPick: (v: T) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1.5 w-full mt-1">
      {options.map(o => (
        <button key={String(o.v)} type="button" onClick={() => onPick(o.v)}
          className={cn("rounded-2xl border py-2 flex flex-col items-center justify-center gap-0.5 transition-colors",
            value === o.v ? "glass-fill" : "border-border text-muted-foreground hover:border-primary/60")}>
          <span className="text-lg leading-none">{o.emoji}</span>
          <span className="text-[11px] leading-tight whitespace-nowrap">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ----------------- Happy Diary Section (행복 한 줄 일기) ----------------- */
// 근거: Three Good Things(Seligman 2005), 감사 일기(Emmons & McCullough 2003), 감정에 이름 붙이기(Lieberman 2007)
const MOODS = [
  { v: 4, emoji: "😊", label: "행복했어요", short: "행복해요" },
  { v: 3, emoji: "🙂", label: "괜찮았어요", short: "괜찮아요" },
  { v: 2, emoji: "😐", label: "그저 그랬어요", short: "그저 그래요" },
  { v: 1, emoji: "😔", label: "힘들었어요", short: "힘들어요" },
];

function HappyDiarySection({ date }: { date: string }) {
  const utils = trpc.useUtils();
  const note = trpc.happy.byDate.useQuery({ date });
  const [mood, setMood] = useState<number>(0);
  const [goodThing, setGoodThing] = useState("");
  const [promise, setPromise] = useState("");
  const initRef = useRef<string | null>(null);
  useEffect(() => {
    if (initRef.current === date || note.isLoading) return;
    initRef.current = date;
    setMood(note.data?.mood ?? 0);
    setGoodThing(note.data?.goodThing ?? "");
    setPromise(note.data?.promise ?? "");
  }, [note.data, note.isLoading, date]);

  const save = trpc.happy.upsert.useMutation({
    onSuccess: () => { utils.happy.byDate.invalidate(); toast.success("오늘의 한 줄이 저장됐어요 💚"); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <section className="mb-4 rounded-2xl bg-card border border-border p-5 md:p-7">
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 md:col-span-4">
          <div className="editorial-eyebrow text-primary mb-2">01 · HAPPY NOTE</div>
          <h2 className="text-xl md:text-2xl font-semibold">행복 한 줄 일기</h2>
          <p className="mt-3 text-muted-foreground text-sm leading-relaxed">
            10초면 끝나요. 좋았던 일을 적고 기분에 이름을 붙이면 마음이 가벼워진다는 연구가 있어요.
          </p>
        </div>
        <div className="col-span-12 md:col-span-8 space-y-5">
          <div>
            <div className="editorial-eyebrow text-muted-foreground mb-2">어제 내 기분은?</div>
            <div className="grid grid-cols-4 gap-2">
              {MOODS.map(m => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setMood(m.v)}
                  className={cn(
                    "border py-3 flex flex-col items-center gap-1 transition-colors",
                    mood === m.v ? "border-primary bg-primary/15" : "border-border hover:border-primary/60",
                  )}
                >
                  <span className="text-2xl">{m.emoji}</span>
                  <span className="text-[11px] text-muted-foreground">{m.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="editorial-eyebrow text-muted-foreground mb-2">어제 나를 위해 한 좋은 일 한 줄</div>
            <Input
              value={goodThing}
              maxLength={300}
              onChange={e => setGoodThing(e.target.value)}
              placeholder="예: 물 2리터 마셨다 / 아이랑 산책했다"
              className="rounded-none bg-transparent h-12"
            />
          </div>
          <div>
            <div className="editorial-eyebrow text-muted-foreground mb-2">오늘 나에게 해 줄 칭찬이나 작은 약속</div>
            <Input
              value={promise}
              maxLength={300}
              onChange={e => setPromise(e.target.value)}
              placeholder="예: 오늘은 밤 11시 전에 자기"
              className="rounded-none bg-transparent h-12"
            />
          </div>
          <div className="flex justify-end">
            <Button
              onClick={() => {
                if (!mood) { toast.error("어제 기분을 먼저 골라 주세요."); return; }
                save.mutate({ date, mood, goodThing, promise });
              }}
              disabled={save.isPending}
              className="glass-btn px-10 h-12"
            >
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : note.data ? "수정" : "저장"}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ----------------- Season Photos Section ----------------- */
export function SeasonPhotosSection() {
  const utils = trpc.useUtils();
  const { user: baUser } = useAuth();
  const myPhotos = trpc.seasons.myPhotos.useQuery();
  const myProgress = trpc.seasons.myProgress.useQuery();

  const upload = trpc.seasons.uploadPhoto.useMutation({
    onSuccess: () => {
      utils.seasons.myPhotos.invalidate();
      toast.success("사진이 업로드되었어요");
    },
    onError: (e) => toast.error(e.message),
  });
  const del = trpc.seasons.deletePhoto.useMutation({
    onSuccess: () => {
      utils.seasons.myPhotos.invalidate();
      toast.success("사진을 삭제했어요");
    },
  });

  const day = myProgress.data?.dayNumber ?? null;
  const total = myProgress.data?.totalDays ?? 13;
  const isDay1 = day === 1;
  const isLastDay = day !== null && day === total;
  const season = myPhotos.data?.season ?? myProgress.data?.season ?? null;

  if (!season) {
    // 시즌이 없으면 섹션 숨김
    return null;
  }

  const photos = myPhotos.data?.photos ?? [];
  const beforePhotos = photos.filter(p => p.slot === "before");
  const progressPhotos = photos.filter(p => p.slot === "progress");
  const afterPhotos = photos.filter(p => p.slot === "after");

  const findOne = (slot: "before" | "after", angle: "front" | "side") =>
    photos.find(p => p.slot === slot && p.angle === angle);

  const handleFile = async (
    file: File,
    slot: "before" | "progress" | "after",
    angle: "front" | "side",
  ) => {
    if (!file.type.startsWith("image/")) {
      toast.error("이미지 파일만 업로드할 수 있어요.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("10MB 이하 이미지만 업로드할 수 있어요.");
      return;
    }
    const b64 = await shrinkFile(file, 1280, 0.82); // 2026-11-22: 몸 사진은 조금 더 크게
    upload.mutate({ slot, angle, photoBase64: b64 });
  };

  return (
    <section className="mb-4 rounded-2xl bg-card border border-border p-5 md:p-7">
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 md:col-span-4">
          <div className="editorial-eyebrow text-muted-foreground mb-2">02 · TRANSFORMATION</div>
          <h2 className="text-xl md:text-2xl font-semibold">비포 / 애프터</h2>
          <p className="mt-3 font-serif italic text-muted-foreground text-sm leading-relaxed">
            챌린지 시작과 끝에 같은 자세로 촬영해 주세요.
            <br />
            <span className="text-foreground">가급적 전신이 다 나오도록 촬영해 주세요.</span>
            <br />매일의 진행 사진은 선택입니다.
          </p>
          <div className="mt-4 text-xs text-muted-foreground">
            BEFORE는 1일차에만, AFTER는 마지막 날(Day {total})에만 등록할 수 있어요.
          </div>
        </div>

        <div className="col-span-12 md:col-span-8 space-y-8">
          {/* BEFORE */}
          <PhotoSlotBlock
            label="BEFORE"
            sublabel={isDay1 ? "오늘이 1일차예요. 전면/측면 두 장을 모두 올려 주세요." : "Day 1에만 등록할 수 있어요."}
            disabled={!isDay1}
            front={findOne("before", "front")}
            side={findOne("before", "side")}
            onPick={(angle, file) => handleFile(file, "before", angle)}
            onDelete={async (id) => { if (await askConfirm("이 사진을 삭제할까요? 삭제하면 되돌릴 수 없어요.")) del.mutate({ id }); }}
            uploading={upload.isPending}
            forceShow={beforePhotos.length > 0 || isDay1}
          />

          {/* PROGRESS — every day */}
          <ProgressBlock
            photos={progressPhotos}
            onPick={(angle, file) => handleFile(file, "progress", angle)}
            onDelete={async (id) => { if (await askConfirm("이 사진을 삭제할까요? 삭제하면 되돌릴 수 없어요.")) del.mutate({ id }); }}
            uploading={upload.isPending}
            disabled={!day}
          />

          {/* AFTER */}
          <PhotoSlotBlock
            label="AFTER"
            sublabel={isLastDay ? "오늘이 마지막 날이에요. 전면/측면 두 장을 모두 올려 주세요." : `Day ${total}에만 등록할 수 있어요.`}
            disabled={!isLastDay}
            front={findOne("after", "front")}
            side={findOne("after", "side")}
            onPick={(angle, file) => handleFile(file, "after", angle)}
            onDelete={async (id) => { if (await askConfirm("이 사진을 삭제할까요? 삭제하면 되돌릴 수 없어요.")) del.mutate({ id }); }}
            uploading={upload.isPending}
            forceShow={afterPhotos.length > 0 || isLastDay}
          />
          {/* 📸 비포·애프터 자랑하기 (2026-11-22): 비포·애프터 앞모습이 둘 다 있을 때 */}
          {(findOne("before", "front") ?? beforePhotos[0]) && (findOne("after", "front") ?? afterPhotos[0]) && (
            <div className="flex justify-center">
              <button type="button" className="rounded-full glass-btn px-6 py-3 font-bold"
                onClick={async () => {
                  const b: any = findOne("before", "front") ?? beforePhotos[0], a2: any = findOne("after", "front") ?? afterPhotos[0];
                  const r = await shareBeforeAfterCard({ name: baUser?.name ?? "크루", avatar: (baUser as any)?.avatarUrl, before: b.photoUrl, after: a2.photoUrl,
                    beforeDate: String(b.takenDate ?? b.createdAt ?? "").slice(0, 10) || undefined, afterDate: String(a2.takenDate ?? a2.createdAt ?? "").slice(0, 10) || undefined });
                  shareToast(r, toast);
                }}>📸 비포 · 애프터 자랑하기</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function PhotoSlotBlock({
  label,
  sublabel,
  disabled,
  front,
  side,
  onPick,
  onDelete,
  uploading,
  forceShow,
}: {
  label: "BEFORE" | "AFTER";
  sublabel: string;
  disabled: boolean;
  front?: { id: number; photoUrl: string; dayNumber: number };
  side?: { id: number; photoUrl: string; dayNumber: number };
  onPick: (angle: "front" | "side", file: File) => void;
  onDelete: (id: number) => void;
  uploading: boolean;
  forceShow: boolean;
}) {
  if (!forceShow) return null;
  return (
    <div className={cn("border hairline p-5", disabled && "opacity-70")}>
      <div className="flex items-baseline justify-between mb-4">
        <div>
          <div className="editorial-eyebrow text-muted-foreground">{label}</div>
          <div className="text-sm text-muted-foreground mt-1">{sublabel}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <PhotoPicker
          label="FRONT"
          ko="전면"
          photo={front}
          disabled={disabled}
          uploading={uploading}
          onPick={(f) => onPick("front", f)}
          onDelete={onDelete}
        />
        <PhotoPicker
          label="SIDE"
          ko="측면"
          photo={side}
          disabled={disabled}
          uploading={uploading}
          onPick={(f) => onPick("side", f)}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
}

function ProgressBlock({
  photos,
  onPick,
  onDelete,
  uploading,
  disabled,
}: {
  photos: Array<{ id: number; photoUrl: string; dayNumber: number; angle: "front" | "side" }>;
  onPick: (angle: "front" | "side", file: File) => void;
  onDelete: (id: number) => void;
  uploading: boolean;
  disabled: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [angle, setAngle] = useState<"front" | "side">("front");
  return (
    <div className={cn("border hairline p-5", disabled && "opacity-70")}>
      <div className="flex items-baseline justify-between mb-4 flex-wrap gap-3">
        <div>
          <div className="editorial-eyebrow text-muted-foreground">PROGRESS · 매일</div>
          <div className="text-sm text-muted-foreground mt-1">
            오늘의 진행 사진을 선택적으로 올릴 수 있어요. (각도 선택 후 사진 추가)
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Select value={angle} onValueChange={(v) => setAngle(v as "front" | "side")}>
            <SelectTrigger className="rounded-none border-foreground/30 w-32 h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="front">전면 (FRONT)</SelectItem>
              <SelectItem value="side">측면 (SIDE)</SelectItem>
            </SelectContent>
          </Select>
          <input
            ref={ref}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPick(angle, f);
              if (ref.current) ref.current.value = "";
            }}
          />
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => ref.current?.click()}
            className="w-16 h-16 rounded-lg border border-primary/70 hover:bg-primary/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors disabled:opacity-40"
            aria-label="사진 추가"
          >
            {uploading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : <Camera className="h-6 w-6 text-primary" />}
          </button>
        </div>
      </div>
      {photos.length === 0 ? (
        <div className="text-sm font-serif italic text-muted-foreground">
          아직 진행 사진이 없어요.
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
          {photos
            .slice()
            .sort((a, b) => b.dayNumber - a.dayNumber)
            .map(p => (
              <div key={p.id} className="relative group border hairline aspect-square overflow-hidden">
                <img src={p.photoUrl} alt="진행 사진" className="w-full h-full object-cover" />
                <div className="absolute top-1 left-1 bg-foreground/80 text-background text-[10px] tracking-wider px-1.5 py-0.5">
                  D{p.dayNumber} · {p.angle === "front" ? "F" : "S"}
                </div>
                <button
                  onClick={() => onDelete(p.id)}
                  className="absolute top-1 right-1 bg-background/80 hover:bg-destructive hover:text-destructive-foreground p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label="삭제"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function PhotoPicker({
  label,
  ko,
  photo,
  disabled,
  uploading,
  onPick,
  onDelete,
}: {
  label: string;
  ko: string;
  photo?: { id: number; photoUrl: string; dayNumber: number };
  disabled: boolean;
  uploading: boolean;
  onPick: (file: File) => void;
  onDelete: (id: number) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <div className="editorial-eyebrow text-muted-foreground">{label}</div>
        <div className="text-xs text-muted-foreground">{ko}</div>
      </div>
      {photo ? (
        <div className="relative aspect-[3/4] border hairline overflow-hidden bg-secondary/30">
          <img src={photo.photoUrl} alt={ko} className="w-full h-full object-cover" />
          <div className="absolute top-2 left-2 bg-foreground/80 text-background text-[10px] tracking-wider px-1.5 py-0.5">
            DAY {photo.dayNumber}
          </div>
          {!disabled && (
            <div className="absolute bottom-2 right-2 flex gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={uploading}
                onClick={() => ref.current?.click()}
                className="rounded-none h-7 text-xs bg-background/80"
              >
                교체
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={uploading}
                onClick={() => onDelete(photo.id)}
                className="rounded-none h-7 text-xs bg-background/80"
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => ref.current?.click()}
          className={cn(
            "aspect-[3/4] w-full rounded-lg border border-primary/70 flex flex-col items-center justify-center gap-2 text-primary transition-colors",
            !disabled && "hover:bg-secondary/40 hover:text-foreground cursor-pointer",
            disabled && "cursor-not-allowed",
          )}
        >
          {uploading ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : (
            <>
              <Camera className="h-6 w-6" />
              <span className="editorial-eyebrow text-xs">사진 추가</span>
            </>
          )}
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          if (ref.current) ref.current.value = "";
        }}
      />
    </div>
  );
}

/* ----------------- Water Section ----------------- */

const WATER_VOLUME_OPTIONS = [300, 400, 500, 600, 700, 800, 900, 1000] as const;
const WATER_DAILY_TARGET_ML = 2000;

function WaterSection({ date, waterCount, userName, onBrag }: { date: string; waterCount?: number; userName?: string; onBrag?: BragFn }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const lastPhotos = useRef<string[]>([]);
  const utils = trpc.useUtils();
  const watersToday = trpc.waters.byDate.useQuery({ date });
  // 2026-11-24 해이: 처음엔 아무것도 안 골라진 상태. 지난번 고른 ml가 남아 있지 않게 매번 다시 고른다
  const [volumeMl, setVolumeMl] = useState<number | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const totalMl = watersToday.data?.totalMl ?? 0;
  const items = watersToday.data?.items ?? [];
  const progressPct = Math.min(100, Math.round((totalMl / WATER_DAILY_TARGET_ML) * 100));

  const create = trpc.waters.multiCreate.useMutation({
    onSuccess: (res) => {
      utils.waters.byDate.invalidate(); utils.rounds.myCounts.invalidate();
      utils.seasons.myProgress.invalidate();
      toast.success(`물 ${res.count}회 기록되었습니다 (${((volumeMl ?? 0) * res.count).toLocaleString()}ml)`);
      setAdding(false);
      setPhotos([]); setVolumeMl(null);
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (e) => toast.error(e.message),
  });

  const del = trpc.waters.delete.useMutation({
    onSuccess: () => {
      utils.waters.byDate.invalidate(); utils.rounds.myCounts.invalidate();
      toast.success("삭제되었습니다");
    },
  });

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    const arr = Array.from(files).slice(0, 8 - photos.length);
    const results: string[] = [];
    for (const f of arr) {
      if (f.size > 30 * 1024 * 1024) {
        toast.error("사진이 너무 커요 (30MB 이하)");
        continue;
      }
      const b64 = await shrinkFile(f); // 2026-11-22: 긴 변 1080px로 줄여서 저장
      results.push(b64);
    }
    setPhotos((prev) => [...prev, ...results]);
  };

  const opened = items.find(it => it.id === openId);
  return (
    <div className="space-y-4">
      <SectionTitle>{userName ? `${userName} 물 기록` : "물 기록"}</SectionTitle>
      <div>
        <div className="flex items-baseline justify-between mb-1">
          <span className="text-[11px] text-muted-foreground">오늘 마신 물</span>
          <span className="text-2xl font-bold tabular-nums text-primary">{totalMl.toLocaleString()}<span className="text-sm ml-0.5">ml</span></span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-secondary overflow-hidden">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${progressPct}%` }} />
        </div>
        <div className="flex items-center justify-between mt-1 text-xs text-muted-foreground">
          <span>{totalMl >= WATER_DAILY_TARGET_ML ? "오늘 수분 목표 달성!" : `목표 ${WATER_DAILY_TARGET_ML.toLocaleString()}ml까지 ${(WATER_DAILY_TARGET_ML - totalMl).toLocaleString()}ml`}</span>
          <span className="tabular-nums">{progressPct}%</span>
        </div>
      </div>

      {!adding && <AddButton label="물 기록 추가" onClick={() => setAdding(true)} count={waterCount} />}
      {adding && (<div className="space-y-3 rounded-xl border border-border p-4">
      {/* 한 잔당 용량 */}
      <div className={cn("text-xs font-bold", volumeMl == null ? "text-amber-300" : "text-muted-foreground")}>{volumeMl == null ? "👇 한 잔 용량을 골라 주세요 (필수)" : `한 잔 ${volumeMl}ml`}</div>
      <div className={cn("grid grid-cols-4 gap-1.5 rounded-lg", volumeMl == null && photos.length > 0 && "nudge")}>
        {WATER_VOLUME_OPTIONS.map((v) => (
          <button key={v} type="button" onClick={() => setVolumeMl(v)}
            className={cn("rounded-lg border py-2 text-xs tabular-nums whitespace-nowrap transition-colors",
              volumeMl === v ? "glass-fill font-semibold" : "border-border text-muted-foreground")}>
            {v}ml
          </button>
        ))}
      </div>

      {/* 사진 (1장 = 1회, 최대 8장) + 자랑하기 */}
      <div className="flex items-center gap-2 flex-wrap">
        {photos.map((p, idx) => (
          <div key={idx} className="relative w-14 h-14 rounded-lg border border-border overflow-hidden">
            <img src={p} alt="" className="w-full h-full object-cover" />
            <button type="button" onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))} className="absolute top-0.5 right-0.5 bg-background/80 rounded-full p-0.5"><X className="h-3 w-3" /></button>
          </div>
        ))}
        {photos.length < 8 && (
          <label className={cn("w-16 h-16 rounded-lg border border-primary/70 hover:bg-primary/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors", photos.length === 0 && "nudge")}>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
            <AlbumIcon />
          </label>
        )}
        {photos.length < 8 && <ShootBox onFile={f => handleFiles([f])} />}
        <span className="text-[11px] text-muted-foreground">사진 1장 = 1회 · 최대 8장</span>
      </div>
      <div className={ACTIONS_ROW}>
        <Button variant="ghost" onClick={() => { setAdding(false); setPhotos([]); setVolumeMl(null); }} className={CANCEL_BTN}>취소</Button>
        <Button
          onClick={() => {
            if (photos.length === 0) { toast.error("물 사진을 1장 이상 첨부해 주세요"); return; }
            if (volumeMl == null) { toast.error("한 잔 용량(ml)을 골라 주세요"); return; }
            lastPhotos.current = photos;
            const newTotal = totalMl + volumeMl * photos.length;
            onBrag?.({ item: "water", label: "물", emoji: "💧", photo: photos[0], add: photos.length,
              feedback: `${volumeMl}ml · 오늘 ${newTotal.toLocaleString()}ml (목표의 ${Math.min(100, Math.round(newTotal / WATER_DAILY_TARGET_ML * 100))}%)`,
              // 2026-11-25 해이: 이번 인증 한 줄 + 오늘 총 마신 양 한 줄
              shareSections: [
                { label: "물 기록", value: `${volumeMl.toLocaleString()}ml${photos.length > 1 ? ` × ${photos.length}잔` : ""}` },
                { label: "오늘 총 마신 양", value: `${newTotal.toLocaleString()}ml (목표의 ${Math.min(100, Math.round(newTotal / WATER_DAILY_TARGET_ML * 100))}%)` },
              ] });
            create.mutate({ recordedDate: date, volumeMl, photoBase64: photos });
          }}
          disabled={create.isPending}
          className={cn(BRAG_BTN, photos.length > 0 && volumeMl != null && !create.isPending && "nudge", volumeMl == null && "opacity-50")}
        >
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "자랑하기"}
        </Button>
      </div>
      </div>)}

      {/* 오늘 마신 물: 메달 (누르면 사진 · 삭제) */}
      <Medals items={(() => { let k = 0; return items.map((it: any) => it.bragged === false
        ? { id: it.id, label: offLabel(date), sub: `${it.volumeMl}ml`, off: true }
        : { id: it.id, label: `${++k}회`, sub: `${it.volumeMl}ml` }); })()} onOpen={setOpenId} />
      <Popup open={!!opened} onClose={() => setOpenId(null)}>
        {opened && (
          <div className="space-y-3">
            <img src={opened.photoUrl} alt="" className="w-full rounded-xl object-cover max-h-[60vh]" />
            <div className="flex items-center justify-between">
              <span className="text-lg font-semibold tabular-nums">{opened.volumeMl}ml</span>
              <Button variant="outline" onClick={async () => { if (!(await askConfirm("이 기록을 삭제할까요? 삭제하면 되돌릴 수 없어요."))) return; del.mutate({ id: opened.id }); setOpenId(null); }} className="rounded-full text-destructive border-destructive/50">
                <Trash2 className="h-4 w-4 mr-1" /> 삭제
              </Button>
            </div>
            <CopyShareButton kind="water" id={opened.id} label="물" sections={[{ label: "물 기록", value: `${opened.volumeMl}ml` }]} />
          </div>
        )}
      </Popup>
    </div>
  );
}
/* ----------------- Kakao Share Banner ----------------- */
function KakaoShareBanner({ text, onClose }: { text: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 12000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm shadow-lg">
      <div className="border hairline bg-[#FEE500] px-5 py-4 flex items-center gap-4">
        <div className="flex-1 min-w-0">
          <div className="text-xs font-bold text-[#3C1E1E] uppercase tracking-wider mb-0.5">인증 완료!</div>
          <div className="text-sm text-[#3C1E1E] font-serif truncate">{text.split("\n")[0]}</div>
        </div>
        <Button
          size="sm"
          className="rounded-none bg-[#3C1E1E] text-[#FEE500] hover:bg-[#2a1414] shrink-0 h-9 px-4 text-xs font-bold uppercase tracking-wider"
          onClick={() => { shareKakao(text); onClose(); }}
        >
          카톡 공유
        </Button>
        <button onClick={onClose} className="text-[#3C1E1E]/60 hover:text-[#3C1E1E] shrink-0">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
