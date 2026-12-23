import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pause, Play } from "@phosphor-icons/react";
import { DiscArtwork } from "./DiscLibrary";

/** The stylus follows chapter position. The motor only controls the visual. */
export default function Turntable({
  game,
  chapters,
  chapter,
  route,
}: {
  game: { id: string; title: string };
  chapters: { id: string; label: string }[];
  chapter: string;
  route?: string;
}) {
  const index = chapters.findIndex((item) => item.id === chapter);
  const angle =
    index < 0 ? -8 : 14 + (index / Math.max(1, chapters.length - 1)) * 24;
  const [moving, setMoving] = useState(true);
  const [visible, setVisible] = useState(!document.hidden);
  const element = useRef<HTMLElement>(null);
  const [inViewport, setInViewport] = useState(true);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) =>
      setInViewport(entry.isIntersecting),
    );
    if (element.current) observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const action = moving ? "暂停唱盘动画" : "继续唱盘动画";
  return (
    <aside
      ref={element}
      className="turntable"
      aria-label={`${game.title} · 篇章唱盘`}
      data-chapter={chapter || "parked"}
      data-spinning={moving && visible && inViewport}
      style={{ "--arm-angle": `${angle}deg` } as CSSProperties}
    >
      <div className="turntable__deck">
        <div className="turntable__rim" aria-hidden="true" />
        <div className="turntable__platter" aria-hidden="true">
          <DiscArtwork game={game} />
        </div>
        <svg
          className="turntable__grooves"
          viewBox="0 0 420 420"
          aria-hidden="true"
        >
          <g fill="none" stroke="#fff" strokeWidth=".8" opacity=".115">
            {Array.from({ length: 32 }, (_, i) => (
              <circle key={i} cx="210" cy="210" r={124 + i * 2.5} />
            ))}
          </g>
        </svg>
        <div className="turntable__spindle" aria-hidden="true" />
        <Tonearm chapter={chapter} />
        <button
          type="button"
          className="turntable__switch"
          aria-pressed={!moving}
          aria-label={action}
          title={action}
          onClick={() => setMoving(!moving)}
        >
          {moving ? <Pause weight="fill" /> : <Play weight="fill" />}
        </button>
        <div className="turntable__stamp" aria-hidden="true">
          <i />
          33⅓ RPM
        </div>
      </div>
      {route && (
        <div className="turntable__caption">
          <span className="turntable__meter" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>{route}</span>
        </div>
      )}
    </aside>
  );
}

/** Coordinates use the deck's top view, with the bearing at (510, 118). */
function Tonearm({ chapter }: { chapter: string }) {
  return (
    <svg className="turntable__arm" viewBox="0 0 600 492" aria-hidden="true">
      <defs>
        <linearGradient id="machined" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#55555a" />
          <stop offset=".1" stopColor="#c9c9cf" />
          <stop offset=".28" stopColor="#ffffff" />
          <stop offset=".47" stopColor="#dadbe0" />
          <stop offset=".72" stopColor="#939498" />
          <stop offset=".9" stopColor="#eeedf0" />
          <stop offset="1" stopColor="#737276" />
        </linearGradient>
        <linearGradient id="gunmetal">
          <stop stopColor="#141317" />
          <stop offset=".24" stopColor="#57565a" />
          <stop offset=".58" stopColor="#28282c" />
          <stop offset=".9" stopColor="#101014" />
          <stop offset="1" stopColor="#565459" />
        </linearGradient>
        <linearGradient id="bearing" x1="0" y1="0" x2="0.7" y2="1">
          <stop stopColor="white" />
          <stop offset=".33" stopColor="#c9c9ca" />
          <stop offset=".63" stopColor="#7c7a80" />
          <stop offset="1" stopColor="#d6d6db" />
        </linearGradient>
        <radialGradient id="bolt" cx=".32" cy=".26" r=".75">
          <stop stopColor="white" />
          <stop offset=".48" stopColor="#bbbabc" />
          <stop offset="1" stopColor="#4f4f53" />
        </radialGradient>
        <path id="arm-pipe" d="M510 111 V257 C510 291 497 300 480 334" />
        <g id="deck-screw">
          <circle r="4.5" fill="#fff" cy=".8" />
          <circle r="4.3" fill="#66636a" />
          <circle r="3.6" fill="url(#bearing)" />
          <path stroke="#6b6a70" d="M-2.7 0H2.7" />
        </g>
      </defs>

      <use href="#deck-screw" transform="translate(20 20) rotate(-35)" />
      <use href="#deck-screw" transform="translate(580 20) rotate(55)" />
      <use href="#deck-screw" transform="translate(580 472) rotate(-15)" />
      <use href="#deck-screw" transform="translate(20 472) rotate(28)" />

      <g className="bearing">
        <circle
          cx="510"
          cy="118"
          r="52"
          fill="url(#bearing)"
          stroke="#77757a"
        />
        <circle cx="510" cy="118" r="48" fill="#222125" />
        <circle
          cx="510"
          cy="118"
          r="44"
          fill="none"
          stroke="#a09fa2"
          strokeDasharray="1 4"
          strokeWidth="4"
        />
        <circle cx="510" cy="118" r="37" fill="url(#bearing)" />
        <circle cx="510" cy="118" r="32" fill="#27272c" />
        <rect
          x="508"
          y="243"
          width="30"
          height="16"
          rx="7"
          fill="url(#gunmetal)"
        />
        <rect
          x="506"
          y="241"
          width="6"
          height="21"
          rx="3"
          fill="url(#machined)"
        />
        <rect
          x="533"
          y="241"
          width="6"
          height="21"
          rx="3"
          fill="url(#machined)"
        />
        <circle cx="551" cy="192" r="13" fill="#27272b" />
        <circle cx="551" cy="191" r="11" fill="url(#bearing)" />
        <path
          d="M551 191 v-34"
          stroke="#424247"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </g>
      <g className="turntable__swing">
        <g className="turntable__lift" key={chapter}>
          <g fill="url(#machined)">
            <rect x="500" y="40" width="20" height="83" rx="3" />
            <rect
              x="489"
              y="23"
              width="42"
              height="45"
              rx="6"
              stroke="#5d5a60"
            />
            <rect
              x="490"
              y="62"
              width="40"
              height="11"
              rx="2"
              fill="url(#gunmetal)"
            />
            <path
              stroke="#222225"
              strokeOpacity=".44"
              d="M490 29h40m-40 4h40m-40 4h40m-40 20h40"
            />
            <path
              d="M494 65h32"
              stroke="#dedde0"
              strokeDasharray="1 3"
              strokeWidth="4"
            />
          </g>
          <g fill="none" strokeLinecap="round">
            <use href="#arm-pipe" stroke="#302f33" strokeWidth="14" />
            <use href="#arm-pipe" stroke="#919298" strokeWidth="12" />
            <use href="#arm-pipe" x="-2" stroke="#e1e1e4" strokeWidth="8" />
            <use href="#arm-pipe" x="-3.5" stroke="#fff" strokeWidth="2.5" />
            <use href="#arm-pipe" x="3.8" stroke="#5b5c64" strokeWidth="2" />
          </g>
          <rect
            x="499"
            y="131"
            width="22"
            height="34"
            rx="5"
            fill="url(#gunmetal)"
          />
          <rect
            x="475"
            y="107"
            width="70"
            height="22"
            rx="4"
            fill="url(#machined)"
          />
          <circle
            cx="510"
            cy="118"
            r="26"
            fill="url(#gunmetal)"
            stroke="#15151b"
          />
          <circle cx="510" cy="118" r="20" fill="url(#bearing)" stroke="#111" />
          <circle
            cx="510"
            cy="118"
            r="14"
            fill="none"
            stroke="#68666b"
            strokeWidth=".7"
          />
          <circle cx="510" cy="118" r="6" fill="url(#bolt)" />
          <g transform="translate(486 320) rotate(26)">
            <rect
              x="-9"
              y="-10"
              width="18"
              height="21"
              rx="3"
              fill="url(#gunmetal)"
            />
            <path
              d="M-7 3h14l7 10v30h-28V13z"
              fill="url(#gunmetal)"
              stroke="#151417"
            />
            <rect x="-11" y="39" width="22" height="7" rx="2" fill="#bb5d39" />
            <path
              d="M12 19h21l4 -4"
              fill="none"
              stroke="#434048"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M12 18h21l3 -3"
              fill="none"
              stroke="#c2c2c4"
              strokeWidth="1"
            />
            <circle cx="-7" cy="26" r="2.7" fill="url(#bolt)" />
            <circle cx="7" cy="26" r="2.7" fill="url(#bolt)" />
          </g>
        </g>
      </g>
    </svg>
  );
}
