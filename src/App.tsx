import { useEffect, useRef, useState, useCallback, lazy, Suspense } from "react";
import { AudioEngine } from "./game/audio";
import { LEVELS, THEMES } from "./game/levels";
import { CHARACTERS, getCharacter, type CharacterDef } from "./game/characters";

const GameCanvas = lazy(() => import("./components/GameCanvas"));
const FeedbackModal = lazy(() => import("./components/FeedbackModal"));

import { isWorldUnlocked, type SaveData } from "./lib/scoring";
import { haptics } from "./lib/hapticsService";
import {
  DEFAULT_PROFILE_ID,
  getActiveProfileId,
  setActiveProfileId,
  loadProfileSave,
  saveProfileData,
  getAvailableProfiles,
  getProfileSummary,
  deleteProfileData,
  sanitizeProfileId,
} from "./lib/storageService";

/* ---------------- SVG icons ---------------- */
const PlayIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 1 L11 6 L2 11 Z" fill="currentColor" /></svg>
);
const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12"><path d="M1.5 6.5 L4.5 9.5 L10.5 2.5" stroke="#241505" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg>
);
const BackIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12"><path d="M8 1 L3 6 L8 11" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg>
);
const SoundIcon = ({ on }: { on: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 16 16">
    <path d="M2 6 H5 L9 2.5 V13.5 L5 10 H2 Z" fill="currentColor" />
    {on ? (
      <path d="M11 5 C12.6 6.6 12.6 9.4 11 11 M13 3.4 C15.4 5.8 15.4 10.2 13 12.6" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    ) : (
      <path d="M11 6 L15 10 M15 6 L11 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    )}
  </svg>
);
const CrtIcon = ({ on }: { on: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
    <rect x="2" y="3" width="12" height="9" rx="2" stroke="currentColor" strokeWidth="1.6" />
    <path d="M6 14 L10 14 M8 12 L8 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    {on && <line x1="4" y1="6" x2="12" y2="6" stroke="currentColor" strokeWidth="1" strokeDasharray="1 1" />}
  </svg>
);
const GamepadIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
    <rect x="1.5" y="4.5" width="13" height="8" rx="3" stroke="currentColor" strokeWidth="1.5" />
    <path d="M4 8.5 H6 M5 7.5 V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="10.5" cy="8.5" r="0.8" fill="currentColor" />
    <circle cx="12" cy="7.5" r="0.8" fill="currentColor" />
  </svg>
);
const FullscreenIcon = ({ isFull }: { isFull: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
    {isFull ? (
      <path d="M5 1 V5 H1 M11 1 V5 H15 M5 15 V11 H1 M11 15 V11 H15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <path d="M1 5 V1 H5 M15 5 V1 H11 M1 11 V15 H5 M15 11 V15 H11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

const FoxMascot = ({ isHappy }: { isHappy?: boolean }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pupilRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    let rafId: number | null = null;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const startLoop = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(update);
    };

    const update = () => {
      rafId = null;
      currentX += (targetX - currentX) * 0.24;
      currentY += (targetY - currentY) * 0.24;

      if (pupilRef.current) {
        pupilRef.current.style.transform = `translate(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px)`;
      }
      if (Math.abs(targetX - currentX) > 0.02 || Math.abs(targetY - currentY) > 0.02) {
        rafId = requestAnimationFrame(update);
      } else {
        currentX = targetX;
        currentY = targetY;
        if (pupilRef.current) {
          pupilRef.current.style.transform = `translate(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px)`;
        }
      }
    };

    const onPointerMove = (e: MouseEvent | TouchEvent | PointerEvent) => {
      if (!svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const eyeScreenX = rect.left + (123 / 210) * rect.width;
      const eyeScreenY = rect.top + (72 / 190) * rect.height;

      let clientX = 0;
      let clientY = 0;
      if ("touches" in e && e.touches.length > 0) {
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      } else if ("clientX" in e) {
        clientX = (e as MouseEvent).clientX;
        clientY = (e as MouseEvent).clientY;
      } else {
        return;
      }

      const dx = clientX - eyeScreenX;
      const dy = clientY - eyeScreenY;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.001) {
        const maxShift = 3.6;
        const factor = Math.min(dist / 140, 1) * maxShift;
        targetX = (dx / dist) * factor;
        targetY = (dy / dist) * factor;
        startLoop();
      }
    };

    const onPointerReset = () => {
      targetX = 0;
      targetY = 0;
      startLoop();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerMove, { passive: true });
    window.addEventListener("touchmove", onPointerMove, { passive: true });
    window.addEventListener("touchstart", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerReset);
    document.addEventListener("mouseleave", onPointerReset);
    window.addEventListener("touchend", onPointerReset);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerMove);
      window.removeEventListener("touchmove", onPointerMove);
      window.removeEventListener("touchstart", onPointerMove);
      window.removeEventListener("pointerleave", onPointerReset);
      document.removeEventListener("mouseleave", onPointerReset);
      window.removeEventListener("touchend", onPointerReset);
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      width="220"
      height="200"
      viewBox="0 0 210 190"
      className="drop-shadow-[0_12px_0_rgba(0,0,0,0.3)] select-none pointer-events-none"
    >
      {/* tail with flame flicker */}
      <g className={`origin-[40px_148px] ${isHappy ? "animate-pulse" : "animate-[flameFlicker_3.2s_ease-in-out_infinite]"}`}>
        <path d="M30 150 Q4 138 10 112 Q26 122 40 118 Q34 138 44 148 Z" fill="#e0702a" />
        <circle cx="13" cy="117" r="9" fill="#fdf3e3" />
        <path d="M14 112 Q6 100 14 90 Q16 102 24 104 Q18 108 14 112 Z" fill="#ff7a2f" />
      </g>
      {/* body */}
      <rect x="40" y="106" width="86" height="62" rx="26" fill="#ff8c3b" />
      <ellipse cx="88" cy="146" rx="26" ry="17" fill="#fdf3e3" />
      {/* head */}
      <circle cx="120" cy="78" r="46" fill="#ff8c3b" />
      {/* ears with subtle twitch */}
      <g className="origin-[120px_78px]">
        <path d="M84 48 L74 6 L110 34 Z" fill="#ff8c3b" />
        <path d="M156 48 L166 6 L130 34 Z" fill="#ff8c3b" />
        <path d="M82 40 L77 16 L99 33 Z" fill="#3c1c0c" />
        <path d="M158 40 L163 16 L141 33 Z" fill="#3c1c0c" />
      </g>
      {/* muzzle */}
      <ellipse cx="138" cy="92" rx="20" ry="14" fill="#fdf3e3" />
      <circle cx="150" cy="87" r="5" fill="#3c1c0c" />

      {/* Cheerful rosy blush cheeks when happy */}
      {isHappy && (
        <g>
          <ellipse cx="106" cy="86" rx="6" ry="4" fill="#ff5a5f" opacity="0.65" />
          <ellipse cx="146" cy="86" rx="6" ry="4" fill="#ff5a5f" opacity="0.65" />
        </g>
      )}

      {/* eyes: smiling crescents when happy, animated blinking pupils otherwise */}
      {isHappy ? (
        <g>
          <path d="M100 75 Q106 67 112 75" stroke="#12262e" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M134 75 Q140 67 146 75" stroke="#12262e" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      ) : (
        <g className="anim-mascot-blink">
          <circle cx="106" cy="72" r="9" fill="#fdf3e3" />
          <circle cx="140" cy="72" r="9" fill="#fdf3e3" />
          <g ref={pupilRef}>
            <circle cx="107.5" cy="72.5" r="4.6" fill="#12262e" />
            <circle cx="109.2" cy="70.6" r="1.6" fill="#ffffff" />
            <circle cx="141.5" cy="72.5" r="4.6" fill="#12262e" />
            <circle cx="143.2" cy="70.6" r="1.6" fill="#ffffff" />
          </g>
        </g>
      )}

      {/* scarf */}
      <path d="M88 108 Q120 122 152 108 L152 120 Q120 134 88 120 Z" fill="#ff5a5f" />
      <path d="M92 116 Q76 132 68 148 L82 150 Q88 134 98 124 Z" fill="#ff5a5f" />
      {/* feet */}
      <rect x="54" y="160" width="20" height="14" rx="6" fill="#c65f22" />
      <rect x="94" y="160" width="20" height="14" rx="6" fill="#c65f22" />
    </svg>
  );
};

const FloatingIsland = ({ onPet }: { onPet?: () => void }) => {
  const [petting, setPetting] = useState(false);
  const [hearts, setHearts] = useState<{ id: number; x: number }[]>([]);

  const handlePet = () => {
    setPetting(true);
    const newId = Date.now();
    setHearts((prev) => [...prev.slice(-3), { id: newId, x: Math.random() * 60 - 30 }]);
    onPet?.();
    setTimeout(() => setPetting(false), 700);
  };

  return (
    <div
      onClick={handlePet}
      className="relative flex flex-col items-center select-none cursor-pointer group transition-transform duration-200 active:scale-95"
      title="Click or tap Ember to pet!"
    >
      {/* Floating Heart / Sparkle Reactions */}
      {hearts.map((h) => (
        <div
          key={h.id}
          className="absolute -top-4 z-30 pointer-events-none anim-heart-float text-xl font-bold select-none"
          style={{ transform: `translateX(${h.x}px)` }}
        >
          ❤️
        </div>
      ))}

      {/* Mascot with gentle breathing & hop on pet */}
      <div className={`relative z-10 transition-transform ${petting ? "anim-mascot-hop" : "anim-breathe"}`}>
        <FoxMascot isHappy={petting} />
      </div>

      {/* Floating Pixel Island Stage */}
      <div className="relative -mt-6 w-[230px] flex flex-col items-center">
        {/* Ground contact shadow */}
        <div className="w-28 h-3 rounded-full bg-[#071620]/60 -mb-2 z-10 blur-[1px]" />

        {/* Grass Top Layer with jagged pixel overhangs */}
        <div className="w-full h-5 bg-[#5cc257] border-2 border-[#0b1f2c] rounded-t-md relative z-10 shadow-[inset_0_2px_0_rgba(255,255,255,0.4)]">
          <div className="absolute -bottom-2 left-3 w-3.5 h-2 bg-[#5cc257] border-b-2 border-x-2 border-[#0b1f2c]" />
          <div className="absolute -bottom-3 left-12 w-4 h-3 bg-[#5cc257] border-b-2 border-x-2 border-[#0b1f2c]" />
          <div className="absolute -bottom-2.5 left-24 w-3.5 h-2.5 bg-[#5cc257] border-b-2 border-x-2 border-[#0b1f2c]" />
          <div className="absolute -bottom-3 right-10 w-4 h-3 bg-[#5cc257] border-b-2 border-x-2 border-[#0b1f2c]" />
          <div className="absolute -bottom-2 right-22 w-3 h-2 bg-[#5cc257] border-b-2 border-x-2 border-[#0b1f2c]" />
        </div>

        {/* Earth Dirt Block with rock flecks & dangling vine */}
        <div className="w-[92%] h-12 bg-[#a5683f] border-x-2 border-b-2 border-[#0b1f2c] rounded-b-lg relative overflow-hidden shadow-[0_8px_0_#071620,0_16px_24px_rgba(0,0,0,0.5)]">
          <div className="absolute inset-x-0 top-0 h-2.5 bg-[#86512f]" />
          <div className="absolute top-4 left-5 w-2.5 h-2 bg-[#86512f] rounded-[1px]" />
          <div className="absolute top-6 left-16 w-3 h-2.5 bg-[#5a341d] rounded-[1px]" />
          <div className="absolute top-4 right-8 w-3 h-2 bg-[#86512f] rounded-[1px]" />
          <div className="absolute bottom-1 right-20 w-2 h-1.5 bg-[#5a341d] rounded-[1px]" />
          <div className="absolute top-1 left-14 w-2 h-7 bg-[#3fae8c] border-x border-b border-[#0b1f2c] rounded-b-sm" />
        </div>
      </div>

      {/* Gentle hint on hover */}
      <span className="mt-2 text-[8px] px-font text-cream/40 opacity-0 group-hover:opacity-100 transition-opacity">
        TAP TO PET EMBER
      </span>
    </div>
  );
};

/* ---------------- screens ---------------- */
type Screen = "menu" | "select" | "levels" | "game";

export default function App() {
  const [activeProfileId, setActiveProfile] = useState<string>(getActiveProfileId);
  const [save, setSave] = useState<SaveData>(() => loadProfileSave(getActiveProfileId()));
  const [screen, setScreen] = useState<Screen>("menu");
  const [selectReturn, setSelectReturn] = useState<"menu" | "levels">("menu");
  const [levelIdx, setLevelIdx] = useState(0);
  const [runScore, setRunScore] = useState(0);
  const [runLives, setRunLives] = useState(3);
  const [runKey, setRunKey] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState<{
    open: boolean;
    context?: { world?: string; score?: number; levelIdx?: number; heroName?: string; note?: string };
  }>({ open: false });
  const [denied, setDenied] = useState(-1);

  const audioRef = useRef<AudioEngine | null>(null);
  if (!audioRef.current) audioRef.current = new AudioEngine();
  const audio = audioRef.current;
  const hero = getCharacter(save.char);

  useEffect(() => {
    saveProfileData(save, activeProfileId);
  }, [save, activeProfileId]);

  const switchProfile = useCallback((profileId: string) => {
    const safeId = sanitizeProfileId(profileId);
    // Persist current save before switching
    saveProfileData(save, activeProfileId);
    setActiveProfileId(safeId);
    setActiveProfile(safeId);
    setSave(loadProfileSave(safeId));
    audio.unlock();
    audio.select();
    haptics.select();
  }, [save, activeProfileId, audio]);

  const deleteProfile = useCallback((profileId: string) => {
    const safeId = sanitizeProfileId(profileId);
    if (safeId === DEFAULT_PROFILE_ID) return;
    deleteProfileData(safeId);
    haptics.delete();
    if (activeProfileId === safeId) {
      setActiveProfileId(DEFAULT_PROFILE_ID);
      setActiveProfile(DEFAULT_PROFILE_ID);
      setSave(loadProfileSave(DEFAULT_PROFILE_ID));
    }
  }, [activeProfileId]);

  useEffect(() => { audio.setSfx(save.sfx); audio.setMusic(save.music); }, [save.sfx, save.music, audio]);
  useEffect(() => () => audio.destroy(), [audio]);

  useEffect(() => {
    const defocus = (ev: MouseEvent) => {
      const t = ev.target as HTMLElement | null;
      const btn = t?.closest?.("button");
      if (btn) (btn as HTMLButtonElement).blur();
    };
    document.addEventListener("click", defocus);
    return () => document.removeEventListener("click", defocus);
  }, []);

  const act = (fn: () => void) => () => { audio.unlock(); audio.select(); fn(); };

  const gotoMenu = act(() => { setScreen("menu"); audio.playMusic("menu"); });
  const gotoLevels = act(() => { setScreen("levels"); audio.playMusic("menu"); });
  const gotoSelect = (from: "menu" | "levels") => { audio.unlock(); audio.select(); setSelectReturn(from); setScreen("select"); };

  const startLevel = (i: number) => {
    audio.unlock();
    audio.select();
    setLevelIdx(i);
    setRunScore(0);
    setRunLives(getCharacter(save.char).lives);
    setRunKey((k) => k + 1);
    setScreen("game");
    audio.playMusic(null);
    setSave((s) => ({
      ...s,
      unlocked: Math.max(s.unlocked, Math.min(LEVELS.length, i + 1)),
    }));
  };

  const handleNext = (score: number, lives: number, _coins?: number) => {
    setSave((s) => {
      const cleared = [...s.cleared];
      cleared[levelIdx] = true;
      return { ...s, cleared, unlocked: Math.max(s.unlocked, Math.min(LEVELS.length, levelIdx + 2)) };
    });
    setRunScore(score);
    setRunLives(Math.max(1, lives));
    setLevelIdx((i) => i + 1);
    setRunKey((k) => k + 1);
  };

  const handleScore = (score: number) => {
    setSave((s) => ({ ...s, high: Math.max(s.high, score) }));
  };

  const handleLevelCleared = useCallback((idx: number, score: number) => {
    setSave((s) => {
      const cleared = [...s.cleared];
      cleared[idx] = true;
      return {
        ...s,
        cleared,
        unlocked: Math.max(s.unlocked, Math.min(LEVELS.length, idx + 2)),
        high: Math.max(s.high, score),
      };
    });
  }, []);

  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    const handleKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) ||
        ev.metaKey ||
        ev.ctrlKey ||
        ev.altKey
      ) {
        return;
      }
      if (ev.code === "KeyF" && !ev.repeat) {
        toggleFullscreen();
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      window.removeEventListener("keydown", handleKey);
    };
  }, [toggleFullscreen]);

  const cycleTouchMode = () => {
    audio.unlock();
    audio.select();
    setSave((s) => ({
      ...s,
      touchMode: s.touchMode === "auto" ? "on" : s.touchMode === "on" ? "off" : "auto",
    }));
  };

  const toggleScanlines = () => {
    audio.unlock();
    audio.select();
    setSave((s) => ({ ...s, scanlines: !s.scanlines }));
  };

  // Proactively prefetch the GameCanvas chunk in the background after the menu first paints
  useEffect(() => {
    const prefetch = () => {
      void import("./components/GameCanvas");
    };
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        (window as unknown as { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(prefetch);
      } else {
        setTimeout(prefetch, 300);
      }
    }
  }, []);

  const clearedCount = save.cleared.filter(Boolean).length;

  return (
    <div className="w-full h-full overflow-hidden font-body text-cream bg-ink">
      {screen === "game" && (
        <Suspense
          fallback={
            <div className="w-full h-full flex flex-col items-center justify-center bg-[#0b1f2c] gap-3 p-6 text-center">
              <div className="w-7 h-7 rounded-full border-3 border-gold border-t-transparent animate-spin" />
              <div className="px-font text-gold text-[10.5px] tracking-widest">
                WARPING TO {LEVELS[levelIdx]?.name?.toUpperCase() || "WORLD"}…
              </div>
              <div className="font-body text-cream/60 text-xs">
                Preparing retro canvas engine
              </div>
            </div>
          }
        >
          <GameCanvas
            key={runKey}
            level={LEVELS[levelIdx]}
            levelIdx={levelIdx}
            totalLevels={LEVELS.length}
            initialScore={runScore}
            initialLives={runLives}
            char={hero}
            highScore={save.high}
            audio={audio}
            scanlines={save.scanlines}
            touchMode={save.touchMode}
            onToggleScanlines={toggleScanlines}
            onCycleTouchMode={cycleTouchMode}
            onNext={handleNext}
            onExit={gotoLevels}
            onRestartRun={() => startLevel(0)}
            onScore={handleScore}
            onLevelCleared={handleLevelCleared}
            onOpenFeedback={(ctx) => setFeedbackModal({ open: true, context: ctx })}
            onVictory={() =>
              setSave((s) => {
                const cleared = [...s.cleared];
                cleared[levelIdx] = true;
                return {
                  ...s,
                  cleared,
                  unlocked: Math.max(s.unlocked, Math.min(LEVELS.length, levelIdx + 2)),
                };
              })
            }
          />
        </Suspense>
      )}

      {screen === "menu" && (
        <MenuScreen
          save={save}
          hero={hero}
          clearedCount={clearedCount}
          audio={audio}
          isFullscreen={isFullscreen}
          activeProfileId={activeProfileId}
          onSwitchProfile={switchProfile}
          onDeleteProfile={deleteProfile}
          onStart={gotoLevels}
          onHeroes={() => gotoSelect("menu")}
          onHelp={() => setShowHelp(true)}
          onOpenFeedback={() => setFeedbackModal({ open: true, context: { note: "Main Menu" } })}
          onToggleSfx={() => { audio.unlock(); setSave((s) => ({ ...s, sfx: !s.sfx })); }}
          onToggleMusic={() => { audio.unlock(); setSave((s) => ({ ...s, music: !s.music })); }}
          onToggleScanlines={toggleScanlines}
          onCycleTouchMode={cycleTouchMode}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      {screen === "select" && (
        <HeroSelect
          charId={save.char}
          audio={audio}
          onBack={() => (selectReturn === "menu" ? gotoMenu() : gotoLevels())}
          onPick={(id) => setSave((s) => ({ ...s, char: id }))}
          onContinue={gotoLevels}
        />
      )}

      {screen === "levels" && (
        <LevelSelect
          save={save}
          hero={hero}
          denied={denied}
          onBack={gotoMenu}
          onHeroes={() => gotoSelect("levels")}
          onPick={(i) => {
            audio.unlock();
            if (isWorldUnlocked(i, save)) startLevel(i);
            else { audio.bump(); setDenied(i); window.setTimeout(() => setDenied(-1), 350); }
          }}
        />
      )}

      {showHelp && <HelpModal onClose={act(() => setShowHelp(false))} />}
      {feedbackModal.open && (
        <Suspense fallback={null}>
          <FeedbackModal
            open={feedbackModal.open}
            onClose={() => setFeedbackModal({ open: false })}
            context={feedbackModal.context}
          />
        </Suspense>
      )}
    </div>
  );
}/* ---------------- menu ---------------- */
function MenuScreen(props: {
  save: SaveData; hero: CharacterDef; clearedCount: number; audio: AudioEngine;
  isFullscreen: boolean;
  activeProfileId: string;
  onSwitchProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onStart: () => void; onHeroes: () => void; onHelp: () => void;
  onOpenFeedback: () => void;
  onToggleSfx: () => void; onToggleMusic: () => void;
  onToggleScanlines: () => void; onCycleTouchMode: () => void;
  onToggleFullscreen: () => void;
}) {
  const moonRef = useRef<HTMLDivElement | null>(null);
  const mtn1Ref = useRef<SVGSVGElement | null>(null);
  const mtn2Ref = useRef<SVGSVGElement | null>(null);
  const mascotRef = useRef<HTMLDivElement | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [customProfileInput, setCustomProfileInput] = useState("");
  const availableProfiles = getAvailableProfiles();

  return (
    <div
      className="relative w-full h-full overflow-y-auto overflow-x-hidden md:overflow-hidden select-none touch-pan-y md:touch-none flex flex-col justify-between no-scrollbar"
      style={{
        background: "linear-gradient(180deg,#071620 0%,#0b1f2c 30%,#123043 70%,#183a4f 100%)",
        overscrollBehaviorX: "none",
        WebkitOverflowScrolling: "touch",
      }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const tx = (e.clientX - r.left) / r.width - 0.5;
        const ty = (e.clientY - r.top) / r.height - 0.5;
        if (moonRef.current) {
          moonRef.current.style.transform = `translate(${(tx * 8).toFixed(2)}px, ${(ty * 5).toFixed(2)}px)`;
        }
        if (mtn1Ref.current) {
          mtn1Ref.current.style.transform = `translateX(${(tx * -14).toFixed(2)}px)`;
        }
        if (mtn2Ref.current) {
          mtn2Ref.current.style.transform = `translateX(${(tx * -26).toFixed(2)}px)`;
        }
        if (mascotRef.current) {
          mascotRef.current.style.transform = `translate(${(tx * 14).toFixed(2)}px, ${(ty * 10).toFixed(2)}px)`;
        }
      }}
    >
      {/* Background layer container with strict overflow-hidden - locks mountain SVGs and effects from horizontal bleeding */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        {/* starfield */}
        {Array.from({ length: 32 }).map((_, i) => (
          <div key={i} className="absolute rounded-full bg-cream/75 pointer-events-none" style={{
            left: `${(i * 37 + 11) % 100}%`, top: `${(i * 23 + 5) % 52}%`, width: i % 4 === 0 ? 3 : 2, height: i % 4 === 0 ? 3 : 2,
            animation: `blinkStep ${2 + (i % 4)}s ease-in-out ${(i % 5) * 0.4}s infinite`,
          }} />
        ))}

        {/* drifting stardust / fireflies */}
        {[0, 1, 2, 3].map((i) => (
          <div key={`star-${i}`} className="absolute rounded-[1px] bg-gold/50 pointer-events-none" style={{
            width: 3, height: 3, top: `${20 + i * 14}%`, left: `${10 + i * 22}%`,
            boxShadow: "0 0 8px rgba(255,201,77,0.7)",
            animation: `floaty ${3 + i * 1.2}s ease-in-out ${i * 0.7}s infinite`,
          }} />
        ))}

        {/* moon with pixel crater shading in open upper right sky */}
        <div
          ref={moonRef}
          className="absolute rounded-full pointer-events-none transition-transform duration-500 ease-out z-0 top-[52px] sm:top-14 md:top-8 right-3 sm:right-6 md:right-14 w-[54px] h-[54px] sm:w-[68px] sm:h-[68px] md:w-[78px] md:h-[78px]"
          style={{
            background: "#ffc94d",
            boxShadow: "0 0 32px 8px rgba(255,201,77,0.25), inset -10px -7px 0 rgba(224,152,38,0.6)",
          }}
        >
          {/* subtle pixel craters */}
          <div className="absolute top-2.5 left-3 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-[#e09826]/40" />
          <div className="absolute top-5 left-6 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#e09826]/35" />
          <div className="absolute bottom-3 left-3 w-1.5 h-1.5 rounded-full bg-[#e09826]/45" />
        </div>

        {/* high drifting clouds (soft, elevated above title and mascot) */}
        {[0, 1, 2].map((i) => (
          <div key={i} className="absolute rounded-full bg-cream/[0.05] pointer-events-none blur-[0.5px]" style={{
            width: 170 + i * 50, height: 28 + i * 6, top: `${4 + i * 4}%`,
            animation: `drift ${55 + i * 20}s linear ${-i * 18}s infinite`,
          }} />
        ))}

        {/* mountain silhouettes with parallax contained cleanly inside background */}
        <svg ref={mtn1Ref} className="absolute bottom-0 w-full pointer-events-none transition-transform duration-500 ease-out" viewBox="0 0 1440 240" preserveAspectRatio="none" style={{ height: "30%", width: "112%", left: "-6%" }}>
          <path d="M0 240 L0 150 Q240 60 480 140 Q720 220 960 120 Q1200 40 1440 130 L1440 240 Z" fill="#0c2331" />
        </svg>
        <svg ref={mtn2Ref} className="absolute bottom-0 w-full pointer-events-none transition-transform duration-500 ease-out" viewBox="0 0 1440 240" preserveAspectRatio="none" style={{ height: "22%", width: "112%", left: "-6%" }}>
          <path d="M0 240 L0 190 Q300 120 640 185 Q980 245 1240 175 Q1360 145 1440 165 L1440 240 Z" fill="#071620" />
        </svg>
      </div>

      {/* Quick Settings Bar at Top */}
      <div className="relative z-20 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2 sm:pt-4 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2.5 bg-[#071620]/90 border-2 border-[#123043] rounded-md px-2 sm:px-3.5 py-1 sm:py-1.5 backdrop-blur-[2px] shadow-[0_3px_0_#071620] shrink-0">
            <span className="w-1.5 sm:w-2 h-1.5 sm:h-2 rounded-[1px] bg-gold animate-pulse" />
            <span className="px-font text-[6.5px] sm:text-[8px] text-mint tracking-wider">HI-SCORE</span>
            <span className="px-font text-[9.5px] sm:text-[13px] text-gold tracking-widest">{String(props.save.high).padStart(6, "0")}</span>
          </div>

          {/* Isolated Player Profile Switcher */}
          <button
            type="button"
            onClick={() => { haptics.tap(); setProfileMenuOpen(true); }}
            className="panel8 !px-2 sm:!px-3 !py-1 sm:!py-1.5 flex items-center gap-1.5 text-xs text-cream/90 hover:text-gold cursor-pointer transition-colors focus-arcade active:translate-y-0.5"
            title="Switch isolated player save slot (multi-user data isolation)"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-mint shrink-0" />
            <span className="px-font text-[6.5px] sm:text-[7.5px] uppercase tracking-wider truncate max-w-[84px] sm:max-w-[120px]">
              {props.activeProfileId.replace(/-/g, " ")}
            </span>
          </button>
        </div>

        {/* Toolbar Toggles - single sleek line on mobile, full labels on larger screens */}
        <div className="flex items-center gap-1 sm:gap-2 flex-nowrap justify-end shrink-0">
          <button
            onClick={props.onToggleFullscreen}
            className="hidden sm:flex panel8 !px-2 sm:!px-2.5 !py-1 sm:!py-1.5 items-center gap-1 sm:gap-1.5 text-xs text-cream/80 hover:text-gold cursor-pointer transition-colors focus-arcade active:translate-y-0.5"
            title="Toggle Fullscreen Zoom (Press F)"
          >
            <FullscreenIcon isFull={props.isFullscreen} />
            <span className="px-font text-[6.5px] sm:text-[7px]">{props.isFullscreen ? "EXIT ZOOM" : "ZOOM"}</span>
          </button>
          <button
            onClick={props.onToggleSfx}
            className="panel8 !p-1.5 sm:!px-2.5 sm:!py-1.5 flex items-center gap-1 sm:gap-1.5 text-xs text-cream/80 hover:text-gold cursor-pointer transition-colors focus-arcade active:translate-y-0.5"
            title="Toggle Sound Effects"
          >
            <SoundIcon on={props.save.sfx} />
            <span className="hidden sm:inline px-font text-[6.5px] sm:text-[7px]">SFX {props.save.sfx ? "ON" : "OFF"}</span>
          </button>
          <button
            onClick={props.onToggleMusic}
            className="panel8 !p-1.5 sm:!px-2.5 sm:!py-1.5 flex items-center gap-1 sm:gap-1.5 text-xs text-cream/80 hover:text-gold cursor-pointer transition-colors focus-arcade active:translate-y-0.5"
            title="Toggle Chiptune Music"
          >
            <SoundIcon on={props.save.music} />
            <span className="hidden sm:inline px-font text-[6.5px] sm:text-[7px]">BGM {props.save.music ? "ON" : "OFF"}</span>
          </button>
          <button
            onClick={props.onToggleScanlines}
            className="panel8 !p-1.5 sm:!px-2.5 sm:!py-1.5 flex items-center gap-1 sm:gap-1.5 text-xs text-cream/80 hover:text-gold cursor-pointer transition-colors focus-arcade active:translate-y-0.5"
            title="Toggle CRT Scanline Effect"
          >
            <CrtIcon on={props.save.scanlines} />
            <span className="hidden sm:inline px-font text-[6.5px] sm:text-[7px]">CRT {props.save.scanlines ? "ON" : "OFF"}</span>
          </button>
          <button
            onClick={props.onCycleTouchMode}
            className="hidden md:flex panel8 !px-2 sm:!px-2.5 !py-1 sm:!py-1.5 items-center gap-1 sm:gap-1.5 text-xs text-cream/80 hover:text-gold cursor-pointer transition-colors focus-arcade active:translate-y-0.5"
            title="Cycle Touch Controls: Auto / Force On / Force Off"
          >
            <GamepadIcon />
            <span className="px-font text-[6.5px] sm:text-[7px]">TOUCH {props.save.touchMode.toUpperCase()}</span>
          </button>
          <button
            onClick={props.onOpenFeedback}
            className="panel8 !p-1.5 sm:!px-2.5 sm:!py-1.5 flex items-center gap-1 sm:gap-1.5 text-xs text-cream/80 hover:text-gold cursor-pointer transition-colors focus-arcade active:translate-y-0.5"
            title="Submit Ideas, Feedback, or Bug Reports"
          >
            <span className="text-mint text-[10px] sm:text-[9px]">💡</span>
            <span className="hidden sm:inline px-font text-[6.5px] sm:text-[7px]">IDEAS</span>
          </button>
        </div>
      </div>

      {/* Main Title & Hero Composition */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 my-auto flex-1 flex flex-col justify-center py-2 sm:py-0">
        <div className="flex items-center justify-between gap-4 md:gap-10 lg:gap-14 flex-col md:flex-row">
          {/* Left Column: Game Title & Cartridge Actions */}
          <div className="max-w-xl w-full flex flex-col items-center md:items-start text-center md:text-left">
            {/* 1. Subtle Retro Arcade Easter Egg Label */}
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-sm bg-[#071620]/90 border-2 border-[#123043] shadow-[0_2px_0_#071620] mb-1 sm:mb-3 self-center md:self-start select-none">
              <span className="w-1.5 h-1.5 rounded-[1px] bg-gold animate-pulse" />
              <span className="px-font text-[6.5px] sm:text-[8px] text-mint tracking-[0.2em] sm:tracking-[0.24em]">
                INSERT COIN // 0 COINS
              </span>
            </div>

            {/* 2. Dominant Game Title with Crisp Stepped Pixel Shadow */}
            <h1
              className="px-font text-ember retro-title-shadow leading-none tracking-wider select-none"
              style={{ fontSize: "clamp(1.9rem, 6.2vw, 4.2rem)", animation: "titlePulse 3.2s ease-in-out infinite" }}
            >
              PIXEL PALS
            </h1>

            {/* 3. Framed Subtitle Banner (Cartridge Plaque) */}
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-[#0b1f2c]/90 border-2 border-gold/50 rounded-sm shadow-[0_3px_0_#071620] mt-1.5 sm:mt-3.5 self-center md:self-start select-none">
              <span className="text-gold text-[7.5px] sm:text-[8.5px]">◆</span>
              <span className="px-font text-gold text-[8.5px] sm:text-[12px] tracking-[0.2em] sm:tracking-[0.24em] retro-sub-shadow font-bold">
                ADVENTURE RUN
              </span>
              <span className="text-gold text-[7.5px] sm:text-[8.5px]">◆</span>
            </div>

            {/* 4. Short Nostalgic Description */}
            <p className="font-body text-cream/80 text-[11px] sm:text-sm mt-1.5 sm:mt-3 max-w-sm sm:max-w-md leading-relaxed">
              Run, leap, and stomp through {LEVELS.length} handcrafted retro worlds to defeat{" "}
              <span className="text-gold font-semibold">Magmor, the Ember King</span> and conquer the cosmic realms.
            </p>

            {/* Mobile Mascot Island (centered on smaller phones only, md+ uses right column) */}
            <div className="block md:hidden my-0 sm:my-2 scale-[0.62] sm:scale-75 -my-4 sm:-my-1 origin-center">
              <FloatingIsland onPet={() => { props.audio.unlock(); props.audio.coin(); }} />
            </div>

            {/* Tactile Real-Game Action Buttons */}
            <div className="flex items-center gap-2 sm:gap-3.5 mt-2 sm:mt-5 flex-wrap justify-center md:justify-start">
              <button
                className="btn8 primary-arcade !text-[10px] sm:!text-[12.5px] !px-5 sm:!px-7 !py-2.5 sm:!py-3.5 group focus-arcade flex items-center gap-1.5 sm:gap-2"
                onClick={props.onStart}
              >
                <span className="transition-transform group-hover:translate-x-1 inline-block text-[8.5px]">▶</span>
                <span>START ADVENTURE</span>
              </button>
              <button
                className="btn8 dark !text-[8.5px] sm:!text-[10.5px] !px-3.5 sm:!px-5 !py-2 sm:!py-3 focus-arcade flex items-center gap-1"
                onClick={props.onHeroes}
              >
                <span className="text-gold">★</span>
                <span>Choose Hero</span>
              </button>
              <button
                className="btn8 blue !text-[8.5px] sm:!text-[10.5px] !px-3.5 sm:!px-5 !py-2 sm:!py-3 focus-arcade"
                onClick={props.onHelp}
              >
                Field Guide
              </button>
            </div>
          </div>

          {/* Right Column: Floating Island Hero Stage (Tablet & Desktop view - side-by-side on iPad!) */}
          <div
            ref={mascotRef}
            className="hidden md:block shrink-0 transition-transform duration-500 ease-out scale-90 lg:scale-100"
          >
            <FloatingIsland onPet={() => { props.audio.unlock(); props.audio.coin(); }} />
          </div>
        </div>

        {/* Sleek Arcade Progress Bar & Active Hero Status Deck */}
        <div className="panel8 mt-2.5 sm:mt-5 px-3 sm:px-5 py-2 sm:py-2.5 flex items-center justify-between gap-3 flex-wrap w-full bg-[#0b1f2c]/95 border-2 border-[#123043] shadow-[0_3px_0_#071620]">
          {/* Active Hero Pill - Clickable to switch */}
          <button
            onClick={props.onHeroes}
            className="flex items-center gap-2 sm:gap-3 text-left hover:opacity-90 transition-all cursor-pointer group p-1 -m-1 rounded focus-arcade"
            title="Click to choose a different hero"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded border-2 border-[#123043] group-hover:border-gold/80 bg-[#183a4f] overflow-hidden flex items-center justify-center shrink-0 transition-colors shadow-[0_2px_0_#071620]">
              <CharPortrait char={props.hero} />
            </div>
            <div className="min-w-0">
              <div className="px-font text-[6px] sm:text-[7px] text-mint tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-[1px] bg-mint inline-block shrink-0" />
                <span>ACTIVE HERO • <span className="text-gold">{props.hero.name.toUpperCase()}</span></span>
                <span className="text-cream/50 text-[5.5px]">({props.hero.species.toUpperCase()})</span>
              </div>
              <div className="font-body text-[10px] sm:text-[11.5px] text-cream/80 mt-0.5 line-clamp-1 flex items-center gap-1">
                <span className="text-gold">★</span>
                <span>{props.hero.passive.name}: {props.hero.passive.desc}</span>
              </div>
            </div>
          </button>

          {/* Worlds Cleared Arcade Tally */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="px-font text-[6px] sm:text-[7px] text-mint tracking-wider">
              WORLDS ({props.clearedCount}/{LEVELS.length})
            </span>
            <div className="flex items-center gap-1 sm:gap-1.5">
              {LEVELS.map((lvl, i) => {
                const isCleared = props.save.cleared[i];
                return (
                  <div
                    key={i}
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded border-2 border-[#0b1f2c] flex items-center justify-center transition-colors ${
                      isCleared
                        ? "bg-gradient-to-b from-[#ffd23f] to-[#e8a92f] shadow-[0_0_6px_rgba(255,201,77,0.4)] text-[#241505]"
                        : "bg-[#183a4f] text-cream/30"
                    }`}
                    title={`${lvl.name}: ${isCleared ? "Cleared!" : "Locked"}`}
                  >
                    {isCleared ? (
                      <CheckIcon />
                    ) : (
                      <span className="px-font text-[6.5px] sm:text-[7.5px]">{i + 1}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Footer copyright, developer credit, & suggestions */}
      <div className="relative z-10 w-full shrink-0 border-t border-[#123043]/80 bg-[#071620]/95 px-3 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between gap-3 text-center mt-2 md:mt-0">
        {/* Left: Handcrafted Worlds Info */}
        <div className="hidden lg:flex items-center gap-2 font-body text-[10.5px] sm:text-[11px] text-cream/40 flex-1 justify-start">
          <span>Pixel Pals: Adventure Run</span>
          <span className="text-cream/20">•</span>
          <span className="text-gold/70 font-mono text-[9px] tracking-wide">{LEVELS.length} WORLDS</span>
        </div>

        {/* Center: BUILT BY ABHISHEK + SUGGESTIONS + Tagline */}
        <div className="flex items-center gap-2 sm:gap-2.5 mx-auto justify-center flex-wrap">
          <a
            href="https://abhiishek.is-a.dev/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded bg-[#0b1f2c] border border-[#1d4258] hover:border-gold/80 hover:bg-[#123043] transition-all duration-150 shadow-[0_2px_0_#071620] hover:shadow-[0_0_12px_rgba(255,201,77,0.35)] cursor-pointer group pointer-events-auto hover:-translate-y-0.5 active:translate-y-0 select-none"
            title="Visit Abhishek's Portfolio (abhiishek.is-a.dev) ↗"
          >
            <span className="w-1.5 h-1.5 rounded-[1px] bg-mint group-hover:bg-gold transition-colors animate-pulse shrink-0" />
            <span className="px-font text-[6.5px] sm:text-[8px] text-cream/90 group-hover:text-gold tracking-wider transition-colors">
              BUILT BY ABHISHEK
            </span>
            <span className="px-font text-[6px] sm:text-[7.5px] text-gold/90 bg-[#1d4258] group-hover:bg-[#ffc94d] group-hover:text-[#0b1f2c] px-1.5 py-0.5 rounded transition-all flex items-center gap-0.5 font-bold">
              <span>PORTFOLIO</span>
              <span className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
            </span>
          </a>

          <button
            type="button"
            onClick={props.onOpenFeedback}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded bg-[#0b1f2c] border border-[#1d4258] hover:border-mint/80 hover:bg-[#123043] transition-all duration-150 shadow-[0_2px_0_#071620] hover:shadow-[0_0_12px_rgba(123,224,195,0.35)] cursor-pointer group pointer-events-auto hover:-translate-y-0.5 active:translate-y-0 select-none"
            title="Submit Feedback, Game Ideas, or Bug Reports"
          >
            <span className="text-mint text-[8px] sm:text-[9px] animate-pulse">💡</span>
            <span className="px-font text-[6.5px] sm:text-[8px] text-cream/90 group-hover:text-mint tracking-wider transition-colors">
              SUGGESTIONS
            </span>
          </button>

          <span className="hidden sm:inline text-cream/20 text-[10px]">{"//"}</span>
          <span className="hidden sm:inline font-body text-[11px] sm:text-[12px] text-gold/80 tracking-wide font-medium">
            CRAFTED WITH PIXEL PASSION
          </span>
        </div>

        {/* Right: Retro Arcade Tag */}
        <div className="hidden lg:flex items-center justify-end font-body text-[10.5px] sm:text-[11px] text-cream/35 flex-1">
          <span>Speedrun • Retro 2D Canvas</span>
        </div>
      </div>

      {/* Multi-User Isolated Profile Slot Modal */}
      {profileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#050f17]/80 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setProfileMenuOpen(false)}
        >
          <div
            className="panel8 w-full max-w-md bg-[#0b1f2c] border-2 border-[#1d4258] p-4 sm:p-5 shadow-[0_8px_0_#071620] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#123043] pb-3">
              <div>
                <h2 className="px-font text-[10px] sm:text-[11px] text-gold tracking-wider">PLAYER SAVE SLOTS</h2>
                <p className="font-body text-xs text-cream/65 mt-1">
                  Isolated storage per player — switch without overwriting progress.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { haptics.tap(); setProfileMenuOpen(false); }}
                className="panel8 !px-2 !py-1 text-xs text-cream/70 hover:text-gold cursor-pointer"
                aria-label="Close save slot modal"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {availableProfiles.map((pid) => {
                const summary = getProfileSummary(pid);
                const isActive = pid === props.activeProfileId;
                return (
                  <div
                    key={pid}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded border-2 transition-all ${
                      isActive
                        ? "bg-[#123043] border-gold/80 shadow-[0_2px_0_#071620]"
                        : "bg-[#071620]/80 border-[#123043] hover:border-mint/50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        props.onSwitchProfile(pid);
                        setProfileMenuOpen(false);
                      }}
                      className="flex-1 text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="px-font text-[8px] sm:text-[9px] text-cream uppercase flex items-center gap-1.5">
                          {isActive && <span className="w-1.5 h-1.5 rounded-full bg-mint inline-block" />}
                          <span>{pid.replace(/-/g, " ")}</span>
                        </div>
                        <div className="font-body text-[11px] text-cream/60 mt-0.5">
                          Worlds: {summary.clearedCount}/{LEVELS.length} • Best: {String(summary.high).padStart(6, "0")}
                        </div>
                      </div>
                      {isActive && (
                        <span className="px-font text-[7px] text-[#0b1f2c] bg-gold px-1.5 py-0.5 rounded">ACTIVE</span>
                      )}
                    </button>

                    {pid !== DEFAULT_PROFILE_ID && (
                      <button
                        type="button"
                        onClick={() => props.onDeleteProfile(pid)}
                        className="px-2 py-1 rounded bg-[#183a4f] hover:bg-red-500/30 text-cream/60 hover:text-red-300 text-xs cursor-pointer transition-colors"
                        title={`Delete save slot ${pid}`}
                      >
                        🗑
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              className="flex items-center gap-2 pt-2 border-t border-[#123043]"
              onSubmit={(e) => {
                e.preventDefault();
                if (customProfileInput.trim()) {
                  props.onSwitchProfile(customProfileInput.trim());
                  setCustomProfileInput("");
                  setProfileMenuOpen(false);
                }
              }}
            >
              <input
                type="text"
                value={customProfileInput}
                onChange={(e) => setCustomProfileInput(e.target.value)}
                maxLength={24}
                placeholder="New player name (e.g. alex)..."
                className="flex-1 bg-[#071620] border-2 border-[#123043] focus:border-mint/70 rounded px-2.5 py-1.5 font-body text-xs text-cream placeholder:text-cream/35 outline-none"
              />
              <button
                type="submit"
                className="btn8 btn8-mint !py-1.5 !px-3 px-font text-[8px] cursor-pointer shrink-0"
              >
                + SLOT
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- hero select ---------------- */
const HERO_THEMES: Record<string, {
  archetype: string;
  badgeBg: string;
  badgeText: string;
  glowColor: string;
  accent: string;
  icon: string;
  sound: (a: AudioEngine) => void;
}> = {
  ember: {
    archetype: "VANGUARD",
    badgeBg: "rgba(255, 140, 59, 0.18)",
    badgeText: "#ff8c3b",
    glowColor: "rgba(255, 140, 59, 0.45)",
    accent: "#ff8c3b",
    icon: "🔥",
    sound: (a) => a.jump(),
  },
  bramble: {
    archetype: "JUGGERNAUT",
    badgeBg: "rgba(224, 152, 38, 0.18)",
    badgeText: "#e09826",
    glowColor: "rgba(224, 152, 38, 0.45)",
    accent: "#e09826",
    icon: "🛡️",
    sound: (a) => a.stomp(),
  },
  pip: {
    archetype: "ACROBAT",
    badgeBg: "rgba(92, 194, 87, 0.18)",
    badgeText: "#7be0c3",
    glowColor: "rgba(123, 224, 195, 0.45)",
    accent: "#7be0c3",
    icon: "🍃",
    sound: (a) => a.spring(),
  },
  zip: {
    archetype: "SPEEDSTER",
    badgeBg: "rgba(79, 176, 232, 0.18)",
    badgeText: "#9fe8ff",
    glowColor: "rgba(159, 232, 255, 0.45)",
    accent: "#9fe8ff",
    icon: "⚡",
    sound: (a) => a.coin(),
  },
};

function StatBar({ label, value, color, maxHighlight }: { label: string; value: number; color: string; maxHighlight?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-1.5">
      <span className="px-font text-[7px] text-cream/70 w-8">{label}</span>
      <div className="flex gap-1 items-center">
        {Array.from({ length: 5 }).map((_, i) => {
          const filled = i < value;
          const isMax = filled && value === 5 && i === 4;
          return (
            <span
              key={i}
              className={`w-3.5 h-2.5 rounded-[2px] border border-[#0b1f2c] transition-all duration-200 ${
                isMax && maxHighlight ? "animate-pulse" : ""
              }`}
              style={{
                background: filled ? color : "#0e2a3a",
                boxShadow: filled ? `0 0 5px ${color}77` : "none",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function HeroSelect(props: {
  charId: string;
  audio: AudioEngine;
  onBack: () => void;
  onPick: (id: string) => void;
  onContinue: () => void;
}) {
  return (
    <div
      className="relative w-full h-full overflow-y-auto overflow-x-hidden no-scrollbar flex flex-col justify-between"
      style={{
        background: "linear-gradient(180deg,#0b1f2c 0%,#123043 62%,#1d4258 100%)",
        overscrollBehavior: "none",
        touchAction: "pan-y",
      }}
    >
      <div className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-8 pt-5 sm:pt-7 flex items-center justify-between gap-3">
        <button className="btn8 dark !text-[10px] !px-4" onClick={props.onBack}>
          <BackIcon /> Back
        </button>
        <h2 className="px-font text-[14px] sm:text-[22px] text-cream title-shadow text-center">
          CHOOSE YOUR HERO
        </h2>
        <div className="text-right hidden sm:block">
          <div className="px-font text-[8px] text-mint tracking-widest">ROSTER</div>
          <div className="px-font text-[12px] text-gold">4 READY</div>
        </div>
      </div>

      <p className="relative z-10 text-center font-body text-[14px] text-cream/70 italic px-4 mt-2 mb-4">
        Every hero brings unique movement physics and a distinct passive ability to the adventure.
      </p>

      {/* Roster Cards Grid */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-2">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 w-full max-w-5xl">
          {CHARACTERS.map((c) => {
            const active = c.id === props.charId;
            const theme = HERO_THEMES[c.id] || HERO_THEMES.ember;
            return (
              <button
                key={c.id}
                onClick={() => {
                  props.audio.unlock();
                  theme.sound(props.audio);
                  props.onPick(c.id);
                }}
                className={`panel8 relative text-left p-4 cursor-pointer transition-all duration-200 hover:-translate-y-2 group ${
                  active
                    ? "-translate-y-1.5"
                    : "hover:border-cream/40"
                }`}
                style={{
                  borderWidth: active ? 4 : 3,
                  borderColor: active ? theme.accent : undefined,
                  boxShadow: active
                    ? `0 0 26px ${theme.glowColor}, 0 6px 0 #071620`
                    : "0 4px 0 #071620",
                }}
              >
                {/* Active Indicator Badge */}
                {active ? (
                  <span
                    className="anim-pop absolute -top-3 right-3 px-font text-[7px] text-[#241505] rounded px-2 py-0.5 border-2 border-[#0b1f2c] shadow-[0_2px_0_#071620]"
                    style={{ background: theme.accent }}
                  >
                    SELECTED
                  </span>
                ) : (
                  <span
                    className="absolute -top-2.5 right-3 px-font text-[6.5px] rounded px-1.5 py-0.5 border border-[#1d4258]"
                    style={{
                      background: theme.badgeBg,
                      color: theme.badgeText,
                    }}
                  >
                    {theme.icon} {theme.archetype}
                  </span>
                )}

                <div className="flex justify-center mb-3">
                  <div
                    className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full border-4 border-[#0b1f2c] shadow-[0_4px_0_#071620] overflow-hidden transition-transform duration-200 group-hover:scale-105 ${
                      active ? "anim-float" : ""
                    }`}
                    style={{
                      background: `linear-gradient(160deg, ${c.bodyDark}55, #1d4258)`,
                    }}
                  >
                    <CharPortrait char={c} />
                  </div>
                </div>

                <div className="text-center mb-3">
                  <div className="px-font text-[12px] sm:text-[14px] text-cream">{c.name.toUpperCase()}</div>
                  <div
                    className="px-font text-[7px] tracking-widest mt-1 flex items-center justify-center gap-1"
                    style={{ color: theme.badgeText }}
                  >
                    <span>{theme.icon}</span>
                    <span>{c.species.toUpperCase()}</span>
                    <span>•</span>
                    <span>{theme.archetype}</span>
                  </div>
                  <p className="font-body text-[12px] text-cream/70 leading-snug mt-1.5 min-h-[38px]">
                    {c.tagline}
                  </p>
                </div>

                {/* Passive Badge */}
                <div
                  className="mb-3 p-2 rounded border"
                  style={{
                    background: active ? `${theme.badgeBg}` : "#071620b3",
                    borderColor: active ? `${theme.accent}66` : "#1d4258",
                  }}
                >
                  <div className="px-font text-[7px] mb-0.5 flex items-center gap-1" style={{ color: theme.accent }}>
                    <span>★</span>
                    <span>{c.passive.name}</span>
                  </div>
                  <div className="font-body text-[11px] text-cream/80 leading-snug">{c.passive.desc}</div>
                </div>

                <div className="space-y-1.5 mb-3">
                  <StatBar label="SPD" value={c.stats.speed} color="#7be0c3" maxHighlight={c.stats.speed === 5} />
                  <StatBar label="JMP" value={c.stats.jump} color="#ffc94d" maxHighlight={c.stats.jump === 5} />
                  <StatBar label="PWR" value={c.stats.power} color="#ff8c3b" maxHighlight={c.stats.power === 5} />
                </div>

                <div className="flex items-center justify-between border-t-2 border-[#0b1f2c] pt-2.5">
                  <span className="px-font text-[7px] text-cream/70">LIVES</span>
                  <span className="flex gap-1">
                    {Array.from({ length: c.lives }).map((_, i) => (
                      <svg key={i} width="13" height="12" viewBox="0 0 16 15">
                        <path d="M8 14 L1.5 7.5 C-0.5 5.5 -0.5 2 2 0.8 C4 0 6 0.8 8 3 C10 0.8 12 0 14 0.8 C16.5 2 16.5 5.5 14.5 7.5 Z" fill="#ff5a5f" stroke="#0b1f2c" strokeWidth="1.2" />
                      </svg>
                    ))}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 pb-6 pt-3 flex justify-center">
        <button
          className="btn8 gold !text-[12px] !px-8 hover:scale-105 transition-transform"
          onClick={() => {
            props.audio.unlock();
            props.audio.select();
            props.onContinue();
          }}
        >
          <PlayIcon /> Confirm &amp; View World Map
        </button>
      </div>
    </div>
  );
}

/* ---------------- world map / level select ---------------- */
const WORLD_METADATA: Record<number, {
  biome: string;
  icon: string;
  hazards: string[];
}> = {
  0: { biome: "MEADOW BIOME", icon: "🌿", hazards: ["Rolling Hills", "Walkers", "Intro Pipes"] },
  1: { biome: "CRYSTAL CAVERN", icon: "💎", hazards: ["Ceiling Stalactites", "Crystal Spikers", "Cave Bats"] },
  2: { biome: "SUNBAKED DUNES", icon: "🏜️", hazards: ["Quicksand Chasms", "Spring Launchers", "Boingers"] },
  3: { biome: "FROST PEAKS", icon: "❄️", hazards: ["Slippery Ice Physics", "Narrow Shelves", "Dive Flyers"] },
  4: { biome: "MAGMA FORGE", icon: "🌋", hazards: ["Volcanic Fireballs", "Molten Lava Seas", "Titan Boss"] },
  5: { biome: "AETHER SKYWAY", icon: "☁️", hazards: ["Wind Updrafts", "Infinite Abyss", "Cloud Springs"] },
  6: { biome: "STARFALL VOID", icon: "✨", hazards: ["Cosmic Zero-G", "6 Orbital Movers", "Laser Spikes"] },
};

function LevelSelect(props: {
  save: SaveData;
  hero: CharacterDef;
  denied: number;
  onBack: () => void;
  onHeroes: () => void;
  onPick: (i: number) => void;
}) {
  return (
    <div
      className="relative w-full h-full overflow-y-auto overflow-x-hidden no-scrollbar flex flex-col justify-between"
      style={{
        background: "linear-gradient(180deg,#0b1f2c 0%,#123043 70%,#1d4258 100%)",
        overscrollBehavior: "none",
        touchAction: "pan-y",
      }}
    >
      <div className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-8 pt-5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button className="btn8 dark !text-[10px] !px-4" onClick={props.onBack}>
            <BackIcon /> Menu
          </button>
          <button
            className="flex items-center gap-2 panel8 !py-1.5 !px-3 cursor-pointer hover:-translate-y-0.5 transition-transform"
            onClick={props.onHeroes}
            title="Change active hero"
          >
            <span className="w-8 h-8 rounded-full overflow-hidden border-2 border-[#0b1f2c]">
              <CharPortrait char={props.hero} />
            </span>
            <span className="px-font text-[8px] text-gold">{props.hero.name.toUpperCase()}</span>
          </button>
        </div>

        <h2 className="px-font text-[16px] sm:text-[22px] text-cream title-shadow text-center">
          WORLD SELECT
        </h2>

        <div className="text-right">
          <div className="px-font text-[7px] sm:text-[8px] text-mint tracking-widest">RECORD SCORE</div>
          <div className="px-font text-[11px] sm:text-[14px] text-gold">
            {String(props.save.high).padStart(6, "0")}
          </div>
        </div>
      </div>

      {/* World Cards */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-6 my-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4 w-full max-w-7xl">
          {LEVELS.map((lv, i) => {
            const th = THEMES[lv.theme];
            const meta = WORLD_METADATA[i] || WORLD_METADATA[0];
            const unlocked = isWorldUnlocked(i, props.save);
            const cleared = props.save.cleared[i];
            const isDenied = props.denied === i;

            return (
              <div
                key={i}
                className={`panel8 relative p-4 flex flex-col items-center justify-between text-center transition-all duration-200 ${
                  isDenied ? "anim-denied" : ""
                } ${unlocked ? "hover:-translate-y-2 hover:border-gold" : "opacity-75"}`}
                style={cleared ? { borderColor: "#ffc94d" } : undefined}
              >
                {/* World Portal Orb with rotating halo ring */}
                <div className="relative flex items-center justify-center my-1">
                  {unlocked && (
                    <div
                      className="absolute -inset-1.5 rounded-full anim-halo-spin pointer-events-none opacity-40"
                      style={{
                        border: "2px dashed #ffc94d",
                      }}
                    />
                  )}

                  <button
                    onClick={() => props.onPick(i)}
                    className={`relative w-24 h-24 rounded-full border-4 border-[#071620] shadow-[0_6px_0_#071620] cursor-pointer transition-transform duration-150 flex items-center justify-center ${
                      unlocked ? "hover:scale-105 active:scale-95" : ""
                    }`}
                    style={{ background: `linear-gradient(160deg, ${th.sky[0]}, ${th.sky[1]} 55%, ${th.farAlt})` }}
                    aria-label={`World ${i + 1}: ${lv.name}`}
                  >
                    {/* Gloss reflection overlay */}
                    <div className="absolute inset-x-2 top-1.5 h-6 rounded-t-full bg-white/20 pointer-events-none" />

                    {unlocked ? (
                      <span className="px-font text-[28px] text-[#0b1f2c]/85 drop-shadow">{i + 1}</span>
                    ) : (
                      <span className="bg-[#071620]/75 rounded-full p-2.5">
                        <LockIconSvg />
                      </span>
                    )}

                    {cleared && (
                      <span className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-gold border-2 border-[#071620] flex items-center justify-center shadow-[0_2px_0_#071620] anim-pop">
                        <CheckIcon />
                      </span>
                    )}
                  </button>
                </div>

                {/* Info & Badges */}
                <div className="mt-3 w-full">
                  <div className="flex items-center justify-center gap-1 text-mint px-font text-[7px] tracking-wider mb-0.5">
                    <span>{meta.icon}</span>
                    <span>{meta.biome}</span>
                  </div>
                  <div className="px-font text-[9px] text-cream leading-tight">{lv.name.toUpperCase()}</div>
                  <div className="font-body text-[12px] text-cream/60 mt-1 italic leading-snug">{lv.sub}</div>

                  {/* 3-Star Rating Indicator for Cleared Worlds */}
                  {cleared && (
                    <div className="mt-1.5 flex items-center justify-center gap-1">
                      <span className="text-gold text-[11px] drop-shadow">★</span>
                      <span className="text-gold text-[11px] drop-shadow">★</span>
                      <span className="text-gold text-[11px] drop-shadow">★</span>
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-center gap-1.5 flex-wrap">
                    {lv.hasBoss && (
                      <span className="px-font text-[7px] text-ember border-2 border-ember2 rounded px-1.5 py-0.5 bg-[#23080d]/80">
                        BOSS
                      </span>
                    )}
                    {th.icy && (
                      <span className="px-font text-[7px] text-[#9fe8ff] border-2 border-[#9fe8ff]/60 rounded px-1.5 py-0.5 bg-[#0b1f2c]/80">
                        ICY
                      </span>
                    )}
                    {th.windUpdraft && (
                      <span className="px-font text-[7px] text-[#70a1ff] border-2 border-[#70a1ff]/60 rounded px-1.5 py-0.5 bg-[#0b1f2c]/80">
                        UPDRAFT
                      </span>
                    )}
                    {th.lowGravity && (
                      <span className="px-font text-[7px] text-[#00fff5] border-2 border-[#00fff5]/60 rounded px-1.5 py-0.5 bg-[#0b1f2c]/80">
                        LOW-GRAV
                      </span>
                    )}
                    {th.hasEruptions && (
                      <span className="px-font text-[7px] text-[#ff8c3b] border-2 border-[#ff8c3b]/60 rounded px-1.5 py-0.5 bg-[#0b1f2c]/80">
                        VOLCANIC
                      </span>
                    )}
                    {cleared ? (
                      <span className="px-font text-[7px] text-gold border-2 border-gold rounded px-1.5 py-0.5 bg-[#0b1f2c]/80">
                        CLEARED
                      </span>
                    ) : unlocked ? (
                      <span className="px-font text-[7px] text-mint border-2 border-mint rounded px-1.5 py-0.5 bg-[#0b1f2c]/80">
                        UNLOCKED
                      </span>
                    ) : (
                      <span className="px-font text-[7px] text-cream/40 border-2 border-cream/20 rounded px-1.5 py-0.5 bg-[#0b1f2c]/80">
                        LOCKED
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => props.onPick(i)}
                  className={`btn8 w-full mt-3 !py-2 !text-[9px] ${
                    cleared ? "gold" : unlocked ? "mint" : "dark opacity-60"
                  }`}
                >
                  {cleared ? "Replay" : unlocked ? "Play" : "Locked"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 pb-5 text-center font-body text-[13px] text-cream/50">
        Clear each world to unlock the next. Your best scores and milestones are saved on this device.
      </div>
    </div>
  );
}

const LockIconSvg = () => (
  <svg width="20" height="20" viewBox="0 0 18 18" fill="none">
    <rect x="3" y="7" width="12" height="9" rx="2" fill="#cfd8dc" />
    <path d="M5.5 7 V5 a3.5 3.5 0 0 1 7 0 V7" stroke="#cfd8dc" strokeWidth="2.4" />
    <circle cx="9" cy="11.5" r="1.6" fill="#0b1f2c" />
  </svg>
);

/* ---------------- character portrait SVG ---------------- */
function CharPortrait({ char }: { char: CharacterDef }) {
  const { body, bodyDark, belly, scarf, earTip } = char;
  return (
    <svg viewBox="0 0 120 120" className="w-full h-full block">
      <rect width="120" height="120" fill="#1d4258" />
      <circle cx="60" cy="66" r="46" fill={bodyDark} opacity="0.35" />
      {/* shoulders */}
      <path d="M22 120 Q26 88 60 86 Q94 88 98 120 Z" fill={body} />
      {/* scarf */}
      <path d="M34 96 Q60 108 86 96 L86 108 Q60 120 34 108 Z" fill={scarf} />
      {char.ears === "fox" && (
        <g>
          <path d="M28 44 L22 8 L52 30 Z" fill={body} />
          <path d="M92 44 L98 8 L68 30 Z" fill={body} />
          <path d="M28 36 L25 16 L42 29 Z" fill={earTip} />
          <path d="M92 36 L95 16 L78 29 Z" fill={earTip} />
          <circle cx="60" cy="58" r="34" fill={body} />
          <ellipse cx="60" cy="70" rx="17" ry="12" fill={belly} />
          <circle cx="60" cy="64" r="4.4" fill="#3c1c0c" />
          <circle cx="47" cy="52" r="6.5" fill={belly} />
          <circle cx="73" cy="52" r="6.5" fill={belly} />
          <circle cx="48.5" cy="53" r="3.2" fill="#12262e" />
          <circle cx="71.5" cy="53" r="3.2" fill="#12262e" />
        </g>
      )}
      {char.ears === "bear" && (
        <g>
          <circle cx="32" cy="32" r="11" fill={body} />
          <circle cx="88" cy="32" r="11" fill={body} />
          <circle cx="32" cy="32" r="5" fill={earTip} />
          <circle cx="88" cy="32" r="5" fill={earTip} />
          <circle cx="60" cy="58" r="35" fill={body} />
          <ellipse cx="60" cy="71" rx="18" ry="13" fill={belly} />
          <ellipse cx="60" cy="65" rx="5.4" ry="4.2" fill="#3c1c0c" />
          <circle cx="46" cy="51" r="5.4" fill={belly} />
          <circle cx="74" cy="51" r="5.4" fill={belly} />
          <circle cx="47" cy="52" r="2.8" fill="#12262e" />
          <circle cx="73" cy="52" r="2.8" fill="#12262e" />
          <path d="M52 78 Q60 84 68 78" stroke="#3c1c0c" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </g>
      )}
      {char.ears === "frog" && (
        <g>
          <circle cx="60" cy="60" r="35" fill={body} />
          <circle cx="42" cy="30" r="12" fill={body} />
          <circle cx="78" cy="30" r="12" fill={body} />
          <circle cx="42" cy="30" r="8" fill={belly} />
          <circle cx="78" cy="30" r="8" fill={belly} />
          <circle cx="42" cy="31" r="4" fill="#12262e" />
          <circle cx="78" cy="31" r="4" fill="#12262e" />
          <ellipse cx="60" cy="74" rx="20" ry="12" fill={belly} />
          <path d="M44 70 Q60 82 76 70" stroke="#2e7d32" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="38" cy="62" r="4.4" fill="#ff8fa3" />
          <circle cx="82" cy="62" r="4.4" fill="#ff8fa3" />
        </g>
      )}
      {char.ears === "bunny" && (
        <g>
          <rect x="36" y="2" width="14" height="42" rx="7" fill={body} />
          <rect x="70" y="2" width="14" height="42" rx="7" fill={body} />
          <rect x="40" y="8" width="6" height="30" rx="3" fill={earTip} />
          <rect x="74" y="8" width="6" height="30" rx="3" fill={earTip} />
          <circle cx="60" cy="60" r="34" fill={body} />
          <ellipse cx="60" cy="72" rx="15" ry="11" fill={belly} />
          <circle cx="60" cy="66" r="3.8" fill="#e2708a" />
          <path d="M60 70 L60 76 M60 76 Q54 82 48 78 M60 76 Q66 82 72 78" stroke="#8d9aa5" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="47" cy="52" r="6" fill={belly} />
          <circle cx="73" cy="52" r="6" fill={belly} />
          <circle cx="48.5" cy="53" r="3" fill="#12262e" />
          <circle cx="71.5" cy="53" r="3" fill="#12262e" />
        </g>
      )}
    </svg>
  );
}

/* ---------------- field guide modal ---------------- */
function HelpModal(props: { onClose: () => void }) {
  const [tab, setTab] = useState<"controls" | "heroes" | "foes" | "tips">("controls");

  const Row = ({ k, label }: { k: string[]; label: string }) => (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-[#0b1f2c]/80">
      <span className="text-cream/90 font-medium">{label}</span>
      <span className="flex gap-1">
        {k.map((x) => (
          <span key={x} className="kbd">{x}</span>
        ))}
      </span>
    </div>
  );

  const FoeCard = ({ color, name, tip, danger }: { color: string; name: string; tip: string; danger: string }) => (
    <div className="flex items-start gap-3 p-2.5 bg-[#071620]/60 rounded border border-[#1d4258]">
      <span className="mt-1 w-4 h-4 rounded-full border-2 border-[#0b1f2c] shrink-0" style={{ background: color }} />
      <div>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-cream text-[14px]">{name}</span>
          <span className="px-font text-[7px] text-coral bg-[#23080d] px-1 py-0.5 rounded border border-coral/40">{danger}</span>
        </div>
        <div className="text-cream/75 text-[13px] mt-0.5">{tip}</div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#071620]/85 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm" onClick={props.onClose}>
      <div
        className="panel8 anim-pop max-w-3xl w-full max-h-[92vh] overflow-y-auto px-5 sm:px-8 py-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4 border-b-2 border-[#0b1f2c] pb-3">
          <h3 className="px-font text-[14px] sm:text-[17px] text-gold title-shadow">
            FIELD GUIDE &amp; MANUAL
          </h3>
          <button className="btn8 red !text-[9px] !px-3 !py-1.5" onClick={props.onClose}>
            ✕ Close
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-2 mb-5 border-b border-[#0b1f2c] pb-2 flex-wrap">
          <button
            onClick={() => setTab("controls")}
            className={`px-font text-[8px] sm:text-[9px] px-3 py-1.5 rounded cursor-pointer transition-colors ${
              tab === "controls" ? "bg-ember text-cream" : "bg-[#1d4258] text-cream/70 hover:text-cream"
            }`}
          >
            CONTROLS
          </button>
          <button
            onClick={() => setTab("heroes")}
            className={`px-font text-[8px] sm:text-[9px] px-3 py-1.5 rounded cursor-pointer transition-colors ${
              tab === "heroes" ? "bg-ember text-cream" : "bg-[#1d4258] text-cream/70 hover:text-cream"
            }`}
          >
            HEROES &amp; PASSIVES
          </button>
          <button
            onClick={() => setTab("foes")}
            className={`px-font text-[8px] sm:text-[9px] px-3 py-1.5 rounded cursor-pointer transition-colors ${
              tab === "foes" ? "bg-ember text-cream" : "bg-[#1d4258] text-cream/70 hover:text-cream"
            }`}
          >
            FOES &amp; HAZARDS
          </button>
          <button
            onClick={() => setTab("tips")}
            className={`px-font text-[8px] sm:text-[9px] px-3 py-1.5 rounded cursor-pointer transition-colors ${
              tab === "tips" ? "bg-ember text-cream" : "bg-[#1d4258] text-cream/70 hover:text-cream"
            }`}
          >
            PRO TIPS
          </button>
        </div>

        {/* Tab 1: Controls */}
        {tab === "controls" && (
          <div className="space-y-4">
            <div className="px-font text-[9px] text-mint tracking-widest">KEYBOARD &amp; TOUCH LAYOUT</div>
            <div className="font-body text-[14px]">
              <Row k={["←", "→", "A", "D"]} label="Run Left / Right" />
              <Row k={["SPACE", "W", "Z", "↑"]} label="Jump (Hold for higher bounce)" />
              <Row k={["SHIFT", "X"]} label="Sprint / Run Fast" />
              <Row k={["↓ + JUMP", "S + SPACE"]} label="Drop through wooden platforms" />
              <Row k={["ESC", "P"]} label="Pause Game" />
            </div>
            <div className="p-3 bg-[#071620]/60 rounded border border-[#1d4258] mt-4">
              <div className="px-font text-[8px] text-gold mb-1">TOUCH DECK CONTROLS</div>
              <p className="text-cream/80 text-[13px] leading-relaxed">
                On mobile or touchscreen devices, an ergonomic on-screen D-pad and Action buttons will appear.
                In <strong>Landscape mode</strong>, controls sit in the left/right thumb wings so gameplay stays crystal clear.
              </p>
            </div>
          </div>
        )}

        {/* Tab 2: Heroes */}
        {tab === "heroes" && (
          <div className="space-y-3">
            <div className="px-font text-[9px] text-mint tracking-widest mb-2">PLAYABLE HEROES</div>
            {CHARACTERS.map((c) => (
              <div key={c.id} className="p-3 bg-[#071620]/60 rounded border border-[#1d4258] flex items-center gap-4">
                <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border-2 border-[#0b1f2c]">
                  <CharPortrait char={c} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-font text-[10px] text-cream">{c.name.toUpperCase()} ({c.species.toUpperCase()})</span>
                    <span className="px-font text-[7px] text-gold bg-[#1d4258] px-1.5 py-0.5 rounded">
                      ★ {c.passive.name}
                    </span>
                  </div>
                  <div className="text-[13px] text-cream/75 mt-0.5 font-medium">{c.passive.desc}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Foes */}
        {tab === "foes" && (
          <div className="space-y-3">
            <div className="px-font text-[9px] text-mint tracking-widest mb-2">FOES &amp; HAZARDS</div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <FoeCard color="#3f9e7e" name="Munchling" danger="LOW" tip="Wanders back and forth. Easily squished from above." />
              <FoeCard color="#d95f76" name="Flutterwing" danger="MEDIUM" tip="Swoops in sine-wave flight arcs. Time your stomp at its peak." />
              <FoeCard color="#e5a13f" name="Boinger" danger="MEDIUM" tip="Leaps toward your position. Catch it mid-hop from above." />
              <FoeCard color="#c04a44" name="Prickler" danger="HIGH" tip="Spiked metal dome — NEVER stomp. Jump over or run underneath." />
              <FoeCard color="#ff6b4a" name="Snapjaw" danger="HIGH" tip="Lurks inside pipes and lunges upwards periodically." />
              <FoeCard color="#3c2226" name="Magmor, Ember King" danger="BOSS" tip="6 stomps on his crown. Watch for sliding ground shockwaves." />
            </div>
          </div>
        )}

        {/* Tab 4: Tips */}
        {tab === "tips" && (
          <div className="space-y-3">
            <div className="px-font text-[9px] text-mint tracking-widest mb-2">SURVIVAL SECRETS</div>
            <div className="space-y-2 text-cream/80 text-[13px] leading-relaxed font-body">
              <div className="p-2.5 bg-[#071620]/60 rounded border border-[#1d4258]">
                <strong className="text-gold">★ Ember Fruit:</strong> Hit glowing <span className="kbd">?</span> or <span className="kbd">Q</span> blocks to find Ember Fruit. Eating it grants an armored size upgrade that absorbs one lethal hit!
              </div>
              <div className="p-2.5 bg-[#071620]/60 rounded border border-[#1d4258]">
                <strong className="text-gold">★ Extra Lives:</strong> Collect 100 coins across your run to automatically earn an extra heart life.
              </div>
              <div className="p-2.5 bg-[#071620]/60 rounded border border-[#1d4258]">
                <strong className="text-gold">★ Combo Stomps:</strong> Stomping multiple foes in a row without touching the ground multiplies score exponentially (+100, +200, +400, +800)!
              </div>
              <div className="p-2.5 bg-[#071620]/60 rounded border border-[#1d4258]">
                <strong className="text-gold">★ Spring Launch Pads:</strong> Golden coiled spring pads launch you into high aerial super-arcs over bottomless chasms and quicksand pits.
              </div>
              <div className="p-2.5 bg-[#071620]/60 rounded border border-[#1d4258]">
                <strong className="text-gold">★ Environmental Biomes:</strong> Master slippery ice in Frostbite Peaks, buoyant updrafts in Aether Skyway, and floaty zero-G physics in Starfall Void!
              </div>
              <div className="p-2.5 bg-[#071620]/60 rounded border border-[#1d4258]">
                <strong className="text-gold">★ Checkpoint Flags:</strong> Touch the mint star flags halfway through every level to secure your respawn point.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
