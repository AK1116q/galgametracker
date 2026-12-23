import {
  routePathname,
  routeMetaFromPath,
  chapterFor,
  routeTitle,
  routeDescription,
  SITE_ORIGIN,
} from "../core/urls.mjs";
import { reviewInfo, findGuideNodes } from "../core/guide-info.mjs";
import { CoverSources } from "./GameCover";
import DiscLibrary, { GameIndex } from "./DiscLibrary";
import Turntable from "./Turntable";
import metadata from "./gallery-metadata.json";
import CatalogPanel from "./CatalogPanel";
import { pageTransition } from "./pageTransition";
import { useInteractionMotion } from "./useInteractionMotion";
import CinematicChrome from "./CinematicChrome";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ChangeEvent, ReactNode, Ref } from "react";
import {
  BookOpen,
  BookmarkSimple,
  GearSix,
  ArrowUpRight,
  ArrowDown,
  ArrowRight,
  ArrowLeft,
  MagnifyingGlass,
  ShieldCheck,
  Check,
  CheckCircle,
  CaretRight,
  VinylRecord,
  Playlist,
  ArrowUp,
  DownloadSimple,
  UploadSimple,
  Clock,
  WarningCircle,
  X,
  FileText,
  FolderOpen,
  List,
} from "@phosphor-icons/react";
import {
  createSession,
  replay,
  recordChoice,
  undo,
  confirmEnding,
  skipChoice,
} from "../core/engine.mjs";
import {
  emptyLibrary,
  STORAGE_KEY,
  MAX_IMPORT_BYTES,
  packKey,
  sessionPackKey,
  validateBackup,
  referencedPackKeys,
  mergeBackup,
} from "../core/backup.mjs";
import { guidePath } from "../core/guide.mjs";
import { PACK_INDEX } from "./packs";
import { PACK_ERROR, useBuiltinPacks } from "./useBuiltinPacks";
import type { Pack, Session, Library, SavedRoute } from "./types";

const SavePlans = lazy(() => import("./SavePlans"));
const StepEvidence = lazy(() => import("./StepEvidence"));
const GuideFeedback = lazy(() => import("./GuideFeedback"));
const RouteBrief = lazy(() => import("./RouteBrief"));

type View = "library" | "game" | "play" | "records" | "settings";
type Navigation = {
  view: View;
  gameId: string;
  activeId: string;
  chapter: string;
  target: string;
};
function readNavigation(): Navigation {
  const params = new URLSearchParams(location.search);
  const requested = params.get("view") as View;
  const direct = routeMetaFromPath(location.pathname, PACK_INDEX);
  if (!requested && direct)
    return {
      view: "game",
      gameId: direct.meta.game.id,
      activeId: "",
      chapter: chapterFor(direct.meta),
      target: `${packKey(direct.meta)}/${direct.route.id}`,
    };
  if (!requested && location.pathname.startsWith("/guides/") && !direct)
    return {
      view: "game",
      gameId: "unavailable-public-guide",
      activeId: "",
      chapter: "",
      target: "",
    };
  const view = ["library", "game", "play", "records", "settings"].includes(
    requested,
  )
    ? requested
    : "library";
  const rememberedGame =
    view === "library" &&
    typeof history.state?.galgameLibrarySelection === "string"
      ? history.state.galgameLibrarySelection
      : "";
  const gameId = params.get("game") || rememberedGame || "white-album-2";
  const target = params.get("target") || "";
  const targetPack =
    requested === "game" &&
    PACK_INDEX.find(
      (m) =>
        m.game.id === gameId &&
        m.routes.some((r) => `${packKey(m)}/${r.id}` === target),
    );
  return {
    view,
    gameId,
    activeId: params.get("session") || "",
    chapter: targetPack ? chapterFor(targetPack) : params.get("chapter") || "",
    target,
  };
}
function navigationUrl(next: Navigation) {
  const known = PACK_INDEX.find(
    (m) =>
      !m.synthetic &&
      m.game.id === next.gameId &&
      m.routes.some((r) => `${packKey(m)}/${r.id}` === next.target),
  );
  if (next.view === "game" && known)
    return routePathname(
      known,
      known.routes.find((r) => `${packKey(known)}/${r.id}` === next.target)!.id,
    );
  const url = new URL("/", location.origin);
  for (const key of ["view", "game", "session", "chapter", "target"])
    url.searchParams.delete(key);
  if (next.view !== "library") url.searchParams.set("view", next.view);
  if (next.view === "game") {
    url.searchParams.set("game", next.gameId);
    if (next.chapter) url.searchParams.set("chapter", next.chapter);
    if (next.target) url.searchParams.set("target", next.target);
  }
  if (next.view === "play" && next.activeId)
    url.searchParams.set("session", next.activeId);
  url.hash = "";
  return url.pathname + url.search;
}
const statusText = (p: Pack) => reviewInfo(p).label;
const dateText = (date: string) =>
  new Date(date).toLocaleDateString("zh-CN", {
    month: "short",
    day: "numeric",
  });

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function readRaw(): string | null | undefined {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return undefined;
  }
}
const STORAGE_ERROR =
  "本地记录暂时无法读取。原数据已保留，请先下载原始备份，避免覆盖。";

function Notice({
  children,
  kind = "",
}: {
  children: ReactNode;
  kind?: string;
}) {
  return (
    <div className={`notice ${kind}`}>
      <WarningCircle size={20} />
      <div>{children}</div>
    </div>
  );
}
function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <BookmarkSimple size={34} weight="duotone" />
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
function SourceDetails({ pack }: { pack: Pack }) {
  return (
    <details className="source-details">
      <summary>
        <FileText size={17} />
        来源与核对说明<span>阅读前请留意剧透</span>
      </summary>
      <div className="source-body">
        <p>{statusText(pack)}。资料核对不等于实机通关。</p>
        {pack.notes?.map((n) => (
          <p key={n}>{n}</p>
        ))}
        {pack.sources.map((s, i) => (
          <p key={s.id}>
            {/^https:\/\//.test(s.reference) ? (
              <a href={s.reference} target="_blank" rel="noreferrer">
                来源 {i + 1}：{new URL(s.reference).hostname}
                <ArrowUpRight size={14} />
              </a>
            ) : (
              s.reference
            )}
            <small>{s.permission}</small>
          </p>
        ))}
        {pack.reviews.map((r, i) => (
          <p key={i}>
            <strong>
              {r.date} · {r.reviewer}
            </strong>
            <small>{r.evidence}</small>
          </p>
        ))}
      </div>
    </details>
  );
}

// Keep published pages stable when new catalog files sort before old ones.
// Unlisted games (including imports) follow the curated shelf.
const shelfRank = new Map(
  [
    "white-album-2",
    "atri",
    "riddle-joker",
    "sabbat-of-the-witch",
    "saya-no-uta",
    "senren-banka",
    "amanatsu",
    "amatsutsumi",
    "aoi-tori",
    "aokana",
    "cafe-stella",
    "christmas-tina",
    "daitoshokan",
    "dracu-riot",
    "eden",
    "eustia",
    "fault-milestone-two",
    "fruit-of-grisaia",
    "future-radio",
    "ginka",
    "gsenjou-no-maou",
    "hapymaher",
    "harmonia",
    "hatsuyuki-sakura",
    "hoshizora-memoria",
    "kinkoi",
    "koikari",
    "kunado-chronicles",
    "loopers",
    "lunaria",
    "making-lovers",
    "marshmallow",
    "mashiroiro-symphony",
    "narcissu",
    "nekopara-vol-0",
    "noble-works",
    "otome-domain",
    "parquet",
    "planetarian",
    "primal-hearts",
    "saku-saku",
    "sankaku-renai",
    "sen-no-hatou",
    "shugaten",
    "stella-of-the-end",
    "study-steady",
    "wagamama",
    "witch-on-the-holy-night",
    "nine-episode-1",
    "nine-episode-2",
    "nine-episode-3",
    "nine-episode-4",
    "konosora",
    "amazing-grace",
    "select-oblige",
    "a-sky-full-of-stars",
    "maitetsu",
    "sousaku-kanojo",
    "fuyukuru",
    "tamayura-mirai",
    "amairo-chocolate",
    "kakenuke",
    "irotoridori",
    "koichoco",
    "ninki-seiyuu",
    "renai-zero",
    "renai-royale",
    "sakura-no-uta",
  ].map((id, index) => [id, index] as const),
);

export default function App() {
  const [entering, setEntering] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useInteractionMotion();
  // Only a successfully read or saved library is safe to export.
  const [snapshot, setSnapshot] = useState<Library | null>(null);
  const library = useMemo<Library>(
    () => snapshot ?? emptyLibrary(),
    [snapshot],
  );
  const [storageProblem, setStorageProblem] = useState("");
  const [restoring, setRestoring] = useState(true);
  const storageRead = useRef(0);
  const libraryRef = useRef<Library>(emptyLibrary());
  const problemRef = useRef("");
  const storedRaw = useRef<string | null | undefined>(undefined);
  const [navigation, setNavigation] = useState<Navigation>(readNavigation);
  const { view, gameId, activeId } = navigation;
  const fullCatalog = view === "settings" || view === "records";
  const { builtins, builtinsRef, ensureBuiltins, ready, failed } =
    useBuiltinPacks(view === "game" ? gameId : "", fullCatalog);
  const problem = storageProblem || (failed ? PACK_ERROR : "");
  const canExport =
    !!snapshot && !restoring && builtins.length === PACK_INDEX.length;
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [previewId, setPreviewId] = useState("");
  const [shelfSelection, setShelfSelection] = useState(
    gameId || "white-album-2",
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [toast, setToast] = useState("");
  const [menu, setMenu] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const jumpToReading = useRef<() => void>(null);
  const packs = useMemo(
    () => [
      ...builtins,
      ...library.packs.filter(
        (p) => !builtins.some((b) => packKey(b) === packKey(p)),
      ),
    ],
    [library.packs, builtins],
  );
  const gameRouteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const meta of PACK_INDEX)
      counts.set(
        meta.game.id,
        (counts.get(meta.game.id) ?? 0) + meta.routes.length,
      );
    for (const p of library.packs)
      counts.set(p.game.id, (counts.get(p.game.id) ?? 0) + p.routes.length);
    return counts;
  }, [library.packs]);
  const allGames = useMemo(() => {
    const games = new Map<
      string,
      { id: string; title: string; aliases: string[] }
    >();
    for (const meta of PACK_INDEX)
      if (!games.has(meta.game.id)) games.set(meta.game.id, meta.game);
    for (const p of library.packs)
      if (!games.has(p.game.id)) games.set(p.game.id, p.game);
    const rank = (id: string) => shelfRank.get(id) ?? shelfRank.size;
    return [...games.values()].sort((a, b) => rank(a.id) - rank(b.id));
  }, [library.packs]);
  const totalRoutes = useMemo(() => {
    let n = 0;
    for (const m of PACK_INDEX) if (!m.synthetic) n += m.routes.length;
    for (const p of library.packs) if (!p.synthetic) n += p.routes.length;
    return n;
  }, [library.packs]);
  const gameReady = ready && (!!snapshot || !!storageProblem);
  const selectedPacks = useMemo(
    () => (gameReady ? packs.filter((p) => p.game.id === gameId) : []),
    [packs, gameId, gameReady],
  );
  const knownMeta = useMemo(
    () =>
      PACK_INDEX.find((m) => m.game.id === gameId) ??
      library.packs.find((p) => p.game.id === gameId),
    [gameId, library.packs],
  );
  const active = library.sessions.find((s) => s.id === activeId);
  const activePack =
    active && packs.find((p) => packKey(p) === sessionPackKey(active));
  const ongoing = [...library.sessions]
    .filter((s) => !s.completed)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const recent = ongoing[0];
  const recentPack =
    recent && packs.find((p) => packKey(p) === sessionPackKey(recent));

  const restoreStorage = useCallback(async () => {
    const read = ++storageRead.current;
    const raw = readRaw();
    function finish(error: string, restored?: Library) {
      // Ignore a slow read after a more recent update or clear in another tab.
      if (read !== storageRead.current) return;
      storedRaw.current = raw;
      problemRef.current = error;
      setStorageProblem(error);
      setRestoring(false);
      // Keep the last valid snapshot for emergency export on a failed read.
      if (restored) {
        libraryRef.current = restored;
        setSnapshot(restored);
      }
    }

    if (raw === undefined) return finish(STORAGE_ERROR);
    try {
      const data = raw === null ? emptyLibrary() : JSON.parse(raw);
      const keys = referencedPackKeys(data);
      for (const pack of builtinsRef.current) keys.delete(packKey(pack));
      const missing = PACK_INDEX.filter((meta) => keys.has(packKey(meta)));
      if (missing.length) {
        // No write may use the previous snapshot while validation is pending.
        storedRaw.current = undefined;
        setRestoring(true);
        const loaded = await ensureBuiltins(missing).catch(() => null);
        if (!loaded) return finish(PACK_ERROR);
        if (read !== storageRead.current) return;
      }
      finish("", validateBackup(data, builtinsRef.current));
    } catch {
      finish(STORAGE_ERROR);
    }
  }, [builtinsRef, ensureBuiltins]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null)
        void restoreStorage();
    };
    window.addEventListener("storage", onStorage);
    void restoreStorage();
    return () => {
      storageRead.current++;
      window.removeEventListener("storage", onStorage);
    };
  }, [restoreStorage]);
  useEffect(() => {
    const pack = PACK_INDEX.find(
      (m) =>
        !m.synthetic &&
        m.game.id === gameId &&
        m.routes.some((r) => `${packKey(m)}/${r.id}` === navigation.target),
    );
    const route = pack?.routes.find(
      (r) => `${packKey(pack)}/${r.id}` === navigation.target,
    );
    const publicRoute = view === "game" && pack && route;
    const title = publicRoute
      ? routeTitle(pack, route)
      : `${{ library: "游戏库", game: "路线选择", play: "路线导航", records: "游玩记录", settings: "数据与设置" }[view]} · 偷吃猫娘达咩哟的galgame攻略收集站`;
    const description = publicRoute
      ? routeDescription(pack, route)
      : "按作品、篇章和目标结局查询 Galgame 攻略，记录进度、收藏路线。";
    document.title = title;
    function meta(key: string, value: string, attribute = "name") {
      let element = document.head.querySelector<HTMLMetaElement>(
        `meta[${attribute}="${key}"]`,
      );
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.append(element);
      }
      element.content = value;
    }
    meta("description", description);
    meta("og:title", title, "property");
    meta("og:description", description, "property");
    meta(
      "robots",
      publicRoute || view === "library" ? "index,follow" : "noindex,follow",
    );
    let canonical = document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );
    if (publicRoute || view === "library") {
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.rel = "canonical";
        document.head.append(canonical);
      }
      canonical.href =
        SITE_ORIGIN + (publicRoute ? routePathname(pack, route.id) : "/");
      meta("og:url", canonical.href, "property");
    } else {
      canonical?.remove();
      document.head.querySelector('meta[property="og:url"]')?.remove();
    }
  }, [view, gameId, navigation.target]);

  useEffect(() => {
    const restore = () => {
      setCatalogOpen(false);
      const restored = readNavigation();
      const previousView =
        document.querySelector<HTMLElement>(".app-shell")?.dataset.view;
      pageTransition(
        () => {
          setNavigation(restored);
          setMenu(false);
        },
        {
          shareDisc:
            (previousView === "library" && restored.view === "game") ||
            (previousView === "game" && restored.view === "library"),
          discGameId: restored.gameId,
        },
      );
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  function navigate(next: View, selection: Partial<Navigation> = {}) {
    setCatalogOpen(false);
    const destination = {
      view: next,
      gameId,
      activeId,
      chapter: "",
      target: "",
      ...selection,
    };
    const url = navigationUrl(destination);
    if (url !== location.pathname + location.search) {
      // The clean home URL carries no work ID. Keep the selected disc on its
      // history entry so browser Back can match both sides of the transfer.
      if (view === "library") {
        history.replaceState(
          {
            ...(history.state && typeof history.state === "object"
              ? history.state
              : {}),
            galgameLibrarySelection:
              next === "game" ? destination.gameId : shelfSelection,
          },
          "",
        );
      }
      history.pushState(
        next === "library"
          ? { galgameLibrarySelection: destination.gameId }
          : null,
        "",
        url,
      );
    }
    pageTransition(
      () => {
        setNavigation(destination);
        setMenu(false);
        if (view !== "game" || next !== "game" || !destination.target)
          window.scrollTo(0, 0);
      },
      {
        shareDisc:
          (view === "library" && next === "game") ||
          (view === "game" && next === "library"),
        discGameId: destination.gameId,
      },
    );
  }
  function commit(next: Library, base: Library = library) {
    if (problemRef.current) {
      setToast("请先处理本地数据读取问题。");
      return false;
    }
    // Storage notifications update the ref before React commits the next render.
    // An event from the old UI must not write a draft made from its stale snapshot.
    if (base !== libraryRef.current) {
      setToast("记录已更新，本次操作未保存。请确认后重试。");
      return false;
    }
    try {
      // A background tab may not have received its storage notification yet.
      if (localStorage.getItem(STORAGE_KEY) !== storedRaw.current) {
        void restoreStorage();
        setToast("记录已在其他页面更新，本次操作未保存。请确认后重试。");
        return false;
      }
      validateBackup(next, builtinsRef.current);
      const raw = JSON.stringify(next);
      localStorage.setItem(STORAGE_KEY, raw);
      storedRaw.current = raw;
      libraryRef.current = next;
      setSnapshot(next);
      return true;
    } catch (error) {
      setToast(`保存失败：${(error as Error).message}。原记录未改变。`);
      return false;
    }
  }
  function bookmarkRoute(pack: Pack, routeId: string, choiceId: string) {
    return commit({
      ...library,
      bookmarks: [
        {
          packKey: packKey(pack),
          routeId,
          choiceId,
          at: new Date().toISOString(),
        },
        ...(library.bookmarks ?? []).filter(
          (b) => b.packKey !== packKey(pack) || b.routeId !== routeId,
        ),
      ].slice(0, 1000),
    });
  }
  function saveSession(session: Session) {
    const next = {
      ...library,
      sessions: library.sessions.map((s) =>
        s.id === session.id ? session : s,
      ),
    };
    return commit(next);
  }
  function resume(session: Session) {
    navigate("play", { activeId: session.id });
  }
  function openGame(id: string) {
    navigate("game", { gameId: id });
  }
  function rememberRoute(chapter: string, target: string) {
    const pack = packs.find((p) =>
      p.routes.some((r) => `${packKey(p)}/${r.id}` === target),
    );
    const route = pack?.routes.find(
      (r) => `${packKey(pack)}/${r.id}` === target,
    );
    if (pack && route) {
      const item = {
        packKey: packKey(pack),
        routeId: route.id,
        at: new Date().toISOString(),
      };
      commit({
        ...library,
        visits: [
          item,
          ...(library.visits ?? []).filter(
            (v) => v.packKey !== item.packKey || v.routeId !== item.routeId,
          ),
        ].slice(0, 100),
      });
    }
    navigate("game", { chapter, target });
  }
  function toggleFavorite(pack: Pack, routeId: string) {
    const favorites = library.favorites ?? [];
    const exists = favorites.some(
      (f) => f.packKey === packKey(pack) && f.routeId === routeId,
    );
    const next = exists
      ? favorites.filter(
          (f) => f.packKey !== packKey(pack) || f.routeId !== routeId,
        )
      : [
          { packKey: packKey(pack), routeId, at: new Date().toISOString() },
          ...favorites,
        ];
    if (commit({ ...library, favorites: next }))
      setToast(exists ? "已取消收藏。" : "已收藏到当前浏览器。");
  }
  function savedRoutes(items: SavedRoute[]) {
    return items.map((item) => {
      const pack = packs.find((p) => packKey(p) === item.packKey);
      const route = pack?.routes.find((r) => r.id === item.routeId);
      if (!pack || !route) return null;
      return (
        <button
          className="saved-route"
          key={`${item.packKey}/${item.routeId}`}
          onClick={() =>
            navigate("game", {
              gameId: pack.game.id,
              chapter: chapterOf(pack),
              target: `${item.packKey}/${item.routeId}`,
            })
          }
        >
          <span>
            <strong>{pack.game.title}</strong>
            <small>{route.safeLabel}</small>
          </span>
          <CaretRight size={18} />
        </button>
      );
    });
  }
  function start(pack: Pack, routeId: string, initialEndingIds: string[]) {
    try {
      const session = createSession(pack, routeId, initialEndingIds) as Session;
      if (commit({ ...library, sessions: [...library.sessions, session] }))
        resume(session);
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  function completedSession(pack: Pack, session: Session) {
    try {
      const updated = confirmEnding(pack, session) as Session;
      const endingId = replay(pack, updated).position.id;
      const completed = library.completed.some(
        (e) => e.packKey === packKey(pack) && e.endingId === endingId,
      )
        ? library.completed
        : [
            ...library.completed,
            { packKey: packKey(pack), endingId, at: new Date().toISOString() },
          ];
      if (
        commit({
          ...library,
          completed,
          sessions: library.sessions.map((s) =>
            s.id === session.id ? updated : s,
          ),
        })
      )
        setToast("通关已记录。");
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const builtinsReady = await ensureBuiltins(PACK_INDEX).catch(() => null);
    if (!builtinsReady) {
      setToast(PACK_ERROR);
      return;
    }
    try {
      if (file.size > MAX_IMPORT_BYTES)
        throw new Error("单个文件请控制在 5 MB 以内。");
      const data = JSON.parse(await file.text());
      const incoming =
        data.format === "galgametracker-backup"
          ? data
          : { ...emptyLibrary(), packs: [data] };
      const base = libraryRef.current;
      const next = mergeBackup(base, incoming, builtinsReady);
      if (commit(next, base)) setToast("导入完成，已有记录已保留。");
    } catch (e) {
      setToast(`无法导入：${(e as Error).message}`);
    }
  }
  function backupRaw() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        setToast("当前浏览器没有可导出的原始数据。");
        return;
      }
      download("偷吃猫娘达咩哟的galgame攻略收集站-原始数据.json", { raw });
    } catch {
      setToast("无法读取原始数据，请检查浏览器是否允许本站使用本地存储。");
    }
  }
  function backup() {
    if (!canExport) return;
    download(
      `偷吃猫娘达咩哟的galgame攻略收集站-${new Date().toISOString().slice(0, 10)}.json`,
      {
        ...library,
        packs,
      },
    );
  }

  const onRecord = view === "game" && !!knownMeta;
  const readingTarget =
    onRecord &&
    navigation.target &&
    selectedPacks.some((pack) =>
      pack.routes.some((r) => `${packKey(pack)}/${r.id}` === navigation.target),
    );
  const hasBookmark =
    readingTarget &&
    library.bookmarks?.some(
      (b) => `${b.packKey}/${b.routeId}` === navigation.target,
    );
  return (
    <div
      data-view={view}
      className={`app-shell ${(view === "game" && navigation.target) || (view === "play" && activePack) ? "reading-mode" : ""}`}
    >
      <CinematicChrome onIntroChange={setEntering} />
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      {view !== "library" && (
        <aside className={`sidebar ${menu ? "open" : ""}`} inert={entering}>
          <div className="sidebar-label">我的空间</div>
          <nav aria-label="主导航">
            <button
              data-view-link="library"
              className={onRecord ? "nav-item back-link" : "nav-item"}
              onClick={() => navigate("library")}
            >
              {onRecord ? (
                <>
                  <ArrowLeft size={19} />
                  返回游戏库
                </>
              ) : (
                <>
                  <BookOpen size={20} />
                  我的游戏库
                  <span className="nav-count">
                    {allGames.filter((g) => g.id !== "demo-game").length}
                  </span>
                </>
              )}
            </button>
          </nav>
          {onRecord && (
            <div className="record-brand" aria-hidden="true">
              <VinylRecord size={24} weight="fill" />
              Galgame Archive
            </div>
          )}
          {readingTarget && (
            <button
              className="guide-jump"
              onClick={() => jumpToReading.current?.()}
            >
              {hasBookmark ? "继续阅读" : "跳到步骤"}
              <ArrowDown size={16} />
            </button>
          )}
          <div className="sidebar-label second-label">整理与维护</div>
          <button
            className={`nav-item ${view === "settings" ? "active" : ""}`}
            onClick={() => navigate("settings")}
          >
            <GearSix size={20} />
            数据与设置
          </button>
          <div className="sidebar-bottom">
            <div className="local-note">
              <span className="tiny-icon">
                <ShieldCheck size={21} />
              </span>
              <strong>本地记录</strong>
              <p>
                记录保存在当前浏览器。
                <br />
                支持导出备份。
              </p>
              <button
                className="text-button"
                disabled={!canExport}
                onClick={backup}
              >
                备份我的记录
                <ArrowUpRight size={15} />
              </button>
            </div>
            <div className="sidebar-version">
              <span></span>
              <span>v0.1</span>
            </div>
          </div>
        </aside>
      )}
      <div className="main-shell">
        {view !== "game" && (
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="mobile-menu icon-button"
                aria-label="打开导航"
                onClick={() => setMenu(!menu)}
              >
                <List size={23} />
              </button>
              <span>攻略站</span>
              <CaretRight size={12} />
              <strong>
                {
                  {
                    library: "游戏库",
                    play: "路线导航",
                    records: "游玩记录",

                    settings: "数据与设置",
                  }[view]
                }
              </strong>
            </div>
            <span className="topbar-right">
              <ShieldCheck size={16} />
              游客使用
            </span>
          </header>
        )}
        <main
          inert={entering}
          ref={mainRef}
          id="main"
          className={`main-content ${view === "play" ? "play-content" : ""}`}
        >
          {problem && (
            <Notice kind="error">
              {problem}
              <button className="text-button" onClick={backupRaw}>
                下载原始数据
              </button>
            </Notice>
          )}
          {view === "library" && (
            <>
              <h1 className="sr-only">游戏攻略</h1>
              <DiscLibrary
                onCatalog={() => {
                  setPreviewId("");
                  setCatalogOpen(true);
                }}
                catalogOpen={catalogOpen}
                previewId={previewId}
                onSelectionChange={setShelfSelection}
                initialId={gameId}
                onOpen={openGame}
                games={allGames
                  .filter((g) => g.id !== "demo-game")
                  .map((g) => ({
                    id: g.id,
                    title: g.title,
                    routes: gameRouteCounts.get(g.id) ?? 0,
                  }))}
              />
            </>
          )}
          <CatalogPanel
            open={catalogOpen}
            close={() => {
              setPreviewId("");
              setCatalogOpen(false);
            }}
          >
            {recent && (
              <section className="continue-panel">
                <div className="continue-icon">
                  <BookmarkSimple size={30} weight="duotone" />
                </div>
                <div className="continue-copy">
                  <span className="eyebrow">
                    {recent ? "CONTINUE YOUR STORY" : "START A NEW CHAPTER"}
                  </span>
                  <h2>
                    {recentPack
                      ? `继续《${recentPack.game.title}》`
                      : "从你的第一条路线开始"}
                  </h2>
                  <p>
                    {recentPack && recent
                      ? `${recentPack.routes.find((r) => r.id === recent.routeId)?.safeLabel} · 已记录 ${recent.events.length} 次选择`
                      : "《白色相簿2》雪菜 CC 路线已整理，等你一边游玩，一边核对。"}
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() =>
                    recent ? resume(recent) : openGame("white-album-2")
                  }
                >
                  {recent ? "继续导航" : "选择路线"}
                  <ArrowRight size={17} />
                </button>
              </section>
            )}
            <div className="section-toolbar">
              <div className="tabs" aria-label="游戏筛选">
                {[
                  ["all", "全部游戏"],
                  ["playing", "正在游玩"],
                  ["completed", "已通关"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    className={filter === id ? "selected" : ""}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                    {id === "all" && (
                      <span>
                        {allGames.filter((g) => g.id !== "demo-game").length}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <label className="search">
                <MagnifyingGlass size={18} />
                <input
                  aria-label="搜索游戏"
                  placeholder="搜索名称、别名…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            </div>
            <GameIndex
              onOpen={openGame}
              onPreview={setPreviewId}
              selectedId={shelfSelection}
              games={allGames
                .filter((g) => g.id !== "demo-game")
                .filter((g) =>
                  [g.title, ...g.aliases]
                    .join(" ")
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .filter(
                  (g) =>
                    filter === "all" ||
                    library.sessions.some(
                      (s) =>
                        packs.find((p) => packKey(p) === sessionPackKey(s))
                          ?.game.id === g.id &&
                        (filter === "completed" ? s.completed : !s.completed),
                    ),
                )
                .map((g) => ({
                  id: g.id,
                  title: g.title,
                  routes: gameRouteCounts.get(g.id) ?? 0,
                }))}
            />
            {(query || filter !== "all") &&
              !allGames.some(
                (g) =>
                  g.id !== "demo-game" &&
                  [g.title, ...g.aliases]
                    .join(" ")
                    .toLowerCase()
                    .includes(query.toLowerCase()) &&
                  (filter === "all" ||
                    library.sessions.some(
                      (s) =>
                        packs.find((p) => packKey(p) === sessionPackKey(s))
                          ?.game.id === g.id &&
                        (filter === "completed" ? s.completed : !s.completed),
                    )),
              ) && (
                <Empty
                  title="这里还没有记录"
                  text="换个名称搜索，或开始一段新的游玩。"
                  action={
                    <button
                      className="button secondary"
                      onClick={() => {
                        setQuery("");
                        setFilter("all");
                      }}
                    >
                      查看全部游戏
                    </button>
                  }
                />
              )}
            <CoverSources />
            <details className="public-directory">
              <summary>按结局浏览全部攻略</summary>
              <ul>
                {PACK_INDEX.filter((m) => !m.synthetic).flatMap((m) =>
                  m.routes.map((r) => (
                    <li key={`${packKey(m)}/${r.id}`}>
                      <a href={routePathname(m, r.id)}>
                        {m.game.title} · {r.safeLabel}
                      </a>
                    </li>
                  )),
                )}
              </ul>
            </details>
            <div className="library-footer">
              <button
                className="text-button"
                onClick={() => navigate("settings")}
              >
                数据与设置
              </button>
              <button
                className="text-button"
                onClick={() => openGame("demo-game")}
              >
                先用虚构示例试试
                <ArrowRight size={15} />
              </button>
            </div>
          </CatalogPanel>
          {view === "game" &&
            (knownMeta ? (
              <GameView
                key={gameId}
                game={knownMeta.game}
                jumpToReading={jumpToReading}
                packs={selectedPacks}
                loading={!problem && !gameReady}
                chapter={navigation.chapter}
                target={navigation.target}
                select={rememberRoute}
                toggleFavorite={toggleFavorite}
                bookmarkRoute={bookmarkRoute}
                library={library}
                start={start}
                resume={resume}
              />
            ) : (
              <Empty
                title="找不到这部作品"
                text="该攻略可能尚未导入本机。"
                action={
                  <button
                    className="button secondary"
                    onClick={() => navigate("library")}
                  >
                    返回游戏库
                  </button>
                }
              />
            ))}
          {view === "play" &&
            (active && activePack ? (
              <PlayView
                key={active.id}
                pack={activePack}
                session={active}
                save={saveSession}
                complete={() => completedSession(activePack, active)}
                back={() => openGame(activePack.game.id)}
                notify={setToast}
                library={library}
                bookmarkRoute={bookmarkRoute}
              />
            ) : (
              <Empty
                title="还没有正在导航的路线"
                text="先选作品、篇章和目标结局，即可查看路线树。"
                action={
                  <button
                    className="button primary"
                    onClick={() => navigate("library")}
                  >
                    去游戏库
                    <ArrowRight size={17} />
                  </button>
                }
              />
            ))}
          {view === "records" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">YOUR READING JOURNAL</div>
                  <h1>收藏与记录</h1>
                  <p>查看已保存的选择和通关记录。</p>
                </div>
                <button
                  className="button secondary"
                  disabled={!canExport}
                  onClick={backup}
                >
                  <DownloadSimple size={17} />
                  导出备份
                </button>
              </div>
              <section className="saved-section">
                <h2>收藏的攻略</h2>
                {(library.favorites?.length ?? 0) > 0 ? (
                  savedRoutes(library.favorites!)
                ) : (
                  <p>在目标路线下点击“收藏攻略”。</p>
                )}
              </section>
              <section className="saved-section">
                <div className="section-toolbar">
                  <h2>最近浏览</h2>
                  {!!library.visits?.length && (
                    <button
                      className="text-button"
                      onClick={() => commit({ ...library, visits: [] })}
                    >
                      清空浏览记录
                    </button>
                  )}
                </div>
                {(library.visits?.length ?? 0) > 0 ? (
                  savedRoutes(library.visits!)
                ) : (
                  <p>暂未浏览攻略。</p>
                )}
              </section>
              <h2>游玩进度</h2>
              <div className="record-summary">
                <div>
                  <strong>{library.sessions.length}</strong>
                  <span>段游玩记录</span>
                </div>
                <div>
                  <strong>{ongoing.length}</strong>
                  <span>条记录进行中</span>
                </div>
                <div>
                  <strong>{library.completed.length}</strong>
                  <span>个结局已确认</span>
                </div>
              </div>
              {!library.sessions.length ? (
                <Empty
                  title="暂无游玩进度"
                  text="开始路线导航后，你的游玩记录会保存在这里。"
                />
              ) : (
                <div className="record-list">
                  {[...library.sessions].reverse().map((s) => {
                    const p = packs.find(
                      (p) => packKey(p) === sessionPackKey(s),
                    )!;
                    return (
                      <button
                        className="record-row"
                        key={s.id}
                        onClick={() => resume(s)}
                      >
                        <span className="record-icon">
                          {s.completed ? (
                            <CheckCircle size={25} weight="duotone" />
                          ) : (
                            <BookmarkSimple size={25} weight="duotone" />
                          )}
                        </span>
                        <span className="record-copy">
                          <strong>{p.game.title}</strong>
                          <span>
                            {
                              p.routes.find((r) => r.id === s.routeId)
                                ?.safeLabel
                            }{" "}
                            · {p.release.label}
                          </span>
                        </span>
                        <span className="record-meta">
                          {s.events.length} 次选择
                          <small>{dateText(s.updatedAt)}</small>
                        </span>
                        <span className={`badge ${s.completed ? "green" : ""}`}>
                          {s.completed ? "已通关" : "进行中"}
                        </span>
                        <CaretRight size={17} />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {view === "settings" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">MAKE YOURSELF AT HOME</div>
                  <h1>数据与设置</h1>
                  <p>备份与恢复本地记录。</p>
                </div>
              </div>
              <section className="settings-section">
                <div className="settings-icon">
                  <FolderOpen size={26} />
                </div>
                <div>
                  <h2>数据存储位置</h2>
                  <p>
                    收藏、浏览记录、游玩进度和导入的攻略仅保存在当前浏览器，不会上传到服务器。换设备、换网址或清除浏览器数据前，请先导出备份。
                  </p>
                  <div className="button-row">
                    <button
                      className="button secondary"
                      onClick={() => navigate("records")}
                    >
                      收藏与记录
                    </button>
                    <button
                      className="button primary"
                      disabled={!canExport}
                      onClick={backup}
                    >
                      <DownloadSimple size={17} />
                      导出全部记录
                    </button>
                    <button
                      className="button secondary"
                      onClick={() => importRef.current?.click()}
                    >
                      <UploadSimple size={17} />
                      导入备份或攻略
                    </button>
                  </div>
                  <small>
                    导入会保留已有数据。遇到相同版本冲突时，会停止导入。
                  </small>
                </div>
              </section>
              <section className="settings-section">
                <div className="settings-icon">
                  <ShieldCheck size={26} />
                </div>
                <div>
                  <h2>攻略显示范围</h2>
                  <p>
                    路线树直接显示目标路径的全部选项，不包含剧情解析。外部来源可能包含剧情内容。
                  </p>
                </div>
              </section>
              <section className="settings-section">
                <div className="settings-icon">
                  <FileText size={26} />
                </div>
                <div>
                  <h2>关于偷吃猫娘达咩哟的galgame攻略收集站</h2>
                  <p>
                    一个面向小规模中文 Galgame 玩家的非官方工具。已收录{" "}
                    {allGames.filter((g) => g.id !== "demo-game").length}
                    部作品、
                    {totalRoutes}
                    条主线／结局路径，资料已核对，仍待实机检查。游戏名称权利属于其权利人。
                  </p>
                  <a
                    className="text-button"
                    href="https://github.com/AK1116q/galgametracker"
                    target="_blank"
                    rel="noreferrer"
                  >
                    项目仓库
                    <ArrowUpRight size={15} />
                  </a>
                </div>
              </section>
            </>
          )}
        </main>
        {view !== "game" && (
          <footer className="page-footer">
            <span>Galgame Archive</span>
            <span></span>
            <span>LOCAL FIRST · v0.1</span>
          </footer>
        )}
      </div>
      <input
        ref={importRef}
        className="visually-hidden"
        type="file"
        accept=".json,application/json"
        aria-label="导入数据文件"
        onChange={importFile}
      />
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button
            className="icon-button"
            onClick={() => setToast("")}
            aria-label="关闭提示"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function chapterOf(pack: Pack) {
  if (pack.game.id === "white-album-2" && pack.release.id === "wa2-pc-cc")
    return "cc";
  if (pack.game.id === "white-album-2" && pack.release.id === "wa2-pc-coda")
    return "coda";
  return "other";
}
// Keep the turntable and back button mounted while the route packs arrive.
function GameView({
  loading,
  game,
  jumpToReading,
  packs,
  chapter: selectedChapter,
  toggleFavorite,
  bookmarkRoute,
  target,
  select,
  library,
  start,
  resume,
}: {
  loading: boolean;
  jumpToReading: Ref<() => void>;
  game: Pack["game"];
  packs: Pack[];
  chapter: string;
  target: string;
  select: (chapter: string, target: string) => void;
  toggleFavorite: (pack: Pack, routeId: string) => void;
  bookmarkRoute: (pack: Pack, routeId: string, choiceId: string) => boolean;
  library: Library;
  start: (p: Pack, r: string, e: string[]) => void;
  resume: (s: Session) => void;
}) {
  const wa2 = game.id === "white-album-2";
  const chapter = selectedChapter || (wa2 ? "" : "other");
  const guideStart = useRef<HTMLDivElement>(null);
  const chapterMenu = useRef<HTMLElement>(null);
  const routeMenu = useRef<HTMLElement>(null);
  const requestedRoute = useRef("");
  const requestedChapter = useRef("");
  const [ready, setReady] = useState(false);
  function showGuide() {
    guideStart.current?.scrollIntoView();
    guideStart.current?.focus({ preventScroll: true });
  }
  function setChapter(value: string) {
    if (value === chapter && !target) return;
    requestedChapter.current = value;
    setReady(false);
    select(value, "");
  }
  // Only follow an explicit choice. History and shared links keep their
  // normal entry position, including the mobile reading shortcut.
  useLayoutEffect(() => {
    if (target && target === requestedRoute.current) {
      showGuide();
    } else if (
      chapter &&
      chapter === requestedChapter.current &&
      matchMedia("(max-width: 840px)").matches
    ) {
      chapterMenu.current?.scrollIntoView();
    }
    requestedRoute.current = "";
    requestedChapter.current = "";
  }, [chapter, target]);
  const production = metadata[game.id as keyof typeof metadata]?.production;
  const stepCounts = useMemo(
    () =>
      new Map(
        packs.flatMap((p) =>
          p.routes.map(
            (r) =>
              [
                `${packKey(p)}/${r.id}`,
                guidePath(p, r.id).nodes.length,
              ] as const,
          ),
        ),
      ),
    [packs],
  );
  useEffect(() => setReady(false), [chapter, target]);
  const chapters = wa2
    ? [
        { id: "ic", label: "IC · 序章", note: "无选项" },
        {
          id: "cc",
          label: "CC · 终章",
          note: "雪菜 · 小春 · 麻理 · 千晶 · 滑雪结局",
        },
        {
          id: "coda",
          label: "Coda · 最终章",
          note: "雪菜 TE · 冬马 TE · 冬马 NE · 通常结局",
        },
        ...(packs.some((p) => chapterOf(p) === "other")
          ? [{ id: "other", label: "其他攻略", note: "导入的版本" }]
          : []),
      ]
    : [{ id: "other", label: "已收录攻略", note: "" }];
  const available = packs.filter((p) => chapterOf(p) === chapter);
  const invalidChapter = !!chapter && !chapters.some((c) => c.id === chapter);
  const options = available.flatMap((pack) =>
    pack.routes.map((route) => ({ pack, route })),
  );
  const selected = options.find(
    ({ pack, route }) => `${packKey(pack)}/${route.id}` === target,
  );

  const bookmark = library.bookmarks?.find(
    (b) => `${b.packKey}/${b.routeId}` === target,
  )?.choiceId;
  const previous =
    selected &&
    [...library.sessions]
      .reverse()
      .find(
        (s) =>
          sessionPackKey(s) === packKey(selected.pack) &&
          s.routeId === selected.route.id &&
          !s.completed,
      );
  const isFavorite =
    library.favorites?.some((f) => `${f.packKey}/${f.routeId}` === target) ??
    false;
  return (
    <div className="game-workspace">
      <Turntable
        game={game}
        chapters={chapters}
        chapter={chapter}
        route={selected?.route.safeLabel}
      />
      <div className="game-workspace__content">
        <div className="page-heading">
          <h1>{game.title}</h1>
          {production && (
            <p className="record-credits">
              <span>{production.developer}</span>
              <span>{production.year}</span>
            </p>
          )}
        </div>
        {(chapters.length > 1 || invalidChapter) && (
          <section
            ref={chapterMenu}
            className="chapter-picker"
            aria-label="选择篇章"
            data-compact={!!chapter && !invalidChapter}
          >
            <h2>
              <Playlist size={21} />
              篇章目录
            </h2>
            <div className="chapter-options">
              {chapters.map((c, i) => (
                <button
                  key={c.id}
                  className={`chapter-button ${chapter === c.id ? "selected" : ""}`}
                  aria-pressed={chapter === c.id}
                  onClick={() => setChapter(c.id)}
                >
                  <span className="track-index" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="track-copy">
                    <strong>{c.label}</strong>
                    {c.note && <small>{c.note}</small>}
                  </span>
                  <CaretRight size={18} aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}
        {!packs.length ? (
          loading && (
            <p className="small-note" role="status">
              正在加载攻略数据…
            </p>
          )
        ) : invalidChapter ? (
          <Notice>链接中的篇章不存在，请重新选择篇章。</Notice>
        ) : target && !selected ? (
          <Notice>此攻略版本或路线不可用，请重新选择目标结局。</Notice>
        ) : null}
        {chapter === "ic" && (
          <section className="chapter-info">
            <h2>IC 没有选项</h2>
            <p>按顺序阅读即可。完成 IC 后进入 CC。</p>
            <button
              className="button secondary"
              onClick={() => setChapter("cc")}
            >
              查看 CC 攻略
            </button>
          </section>
        )}
        {!!packs.length && chapter && !invalidChapter && chapter !== "ic" && (
          <section
            className="target-picker"
            ref={routeMenu}
            aria-label="选择目标结局"
            aria-describedby={
              chapter === "coda" ? "coda-requirement" : undefined
            }
          >
            <h2>
              <Playlist size={21} />
              攻略路线 <span>共 {options.length} 条</span>
            </h2>
            <div className="chapter-options">
              {options.map(({ pack, route }, i) => {
                const id = `${packKey(pack)}/${route.id}` as const;
                // The Coda chapter already lists its shared prerequisite.
                const required = route.requiredEndingIds
                  .filter(
                    (id) => chapter !== "coda" || id !== "setsuna-cc-completed",
                  )
                  .map(
                    (ending) =>
                      pack.endings.find((e) => e.id === ending)?.safeLabel ??
                      ending,
                  );
                return (
                  <button
                    key={id}
                    aria-pressed={target === id}
                    className={`chapter-button ${target === id ? "selected" : ""}`}
                    onClick={() => {
                      if (target === id) {
                        showGuide();
                      } else {
                        requestedRoute.current = id;
                        select(chapter, id);
                      }
                    }}
                  >
                    <span className="track-index" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="track-copy">
                      <strong>{route.safeLabel}</strong>
                      {required.length > 0 && (
                        <small>前置：{required.join("、")}</small>
                      )}
                    </span>
                    <span className="track-steps">{stepCounts.get(id)} 步</span>
                    <CaretRight size={17} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
            {chapter === "coda" && (
              <p className="small-note" id="coda-requirement">
                完成 CC 雪菜结局后进入 Coda。
              </p>
            )}
          </section>
        )}
        {selected && (
          <>
            <div
              ref={guideStart}
              tabIndex={-1}
              role="group"
              aria-label={`${selected.route.safeLabel} 攻略操作`}
              className="record-actions"
            >
              <button
                className="text-button"
                onClick={() => {
                  routeMenu.current?.scrollIntoView();
                  routeMenu.current
                    ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
                    ?.focus();
                }}
              >
                <ArrowUp size={16} />
                切换路线
              </button>
              <button
                className="button secondary favorite-toggle"
                aria-pressed={isFavorite}
                onClick={() => toggleFavorite(selected.pack, selected.route.id)}
              >
                <BookmarkSimple
                  size={18}
                  weight={isFavorite ? "fill" : "regular"}
                />
                {isFavorite ? "已收藏 · 点击取消" : "收藏攻略"}
              </button>
            </div>
            <GuideTree
              key={target}
              pack={selected.pack}
              routeId={selected.route.id}
              bookmark={bookmark}
              jumpToReading={jumpToReading}
              onBookmark={(choiceId) =>
                bookmarkRoute(selected.pack, selected.route.id, choiceId)
              }
            />
            <section className="tracking-tools">
              <h2>记录进度（可选）</h2>
              <p>
                查看攻略无需记录。开启后，可以逐次保存你在游戏中的实际选择。
              </p>
              {previous ? (
                <button
                  className="button secondary"
                  onClick={() => resume(previous)}
                >
                  继续已有记录
                </button>
              ) : (
                <>
                  {selected.route.requiredEndingIds.length > 0 && (
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={ready}
                        onChange={(e) => setReady(e.target.checked)}
                      />
                      我已完成：
                      {selected.route.requiredEndingIds
                        .map(
                          (id) =>
                            selected.pack.endings.find((e) => e.id === id)
                              ?.safeLabel ?? id,
                        )
                        .join("、")}
                    </label>
                  )}
                  <button
                    className="button secondary"
                    disabled={
                      selected.pack.status === "withdrawn" ||
                      (selected.route.requiredEndingIds.length > 0 && !ready)
                    }
                    onClick={() =>
                      start(
                        selected.pack,
                        selected.route.id,
                        selected.route.requiredEndingIds,
                      )
                    }
                  >
                    开始记录进度
                  </button>
                </>
              )}
            </section>
            <SourceDetails pack={selected.pack} />
          </>
        )}
      </div>
    </div>
  );
}

function GuideTree({
  pack,
  routeId,
  session,
  save,
  complete,
  bookmark,
  jumpToReading,
  onBookmark,
}: {
  pack: Pack;
  routeId: string;
  bookmark?: string;
  jumpToReading?: Ref<() => void>;
  onBookmark?: (choiceId: string) => boolean;
  session?: Session;
  save?: (s: Session) => boolean;
  complete?: () => void;
}) {
  const [alternatives, setAlternatives] = useState(true);
  const [search, setSearch] = useState("");
  const [focused, setFocused] = useState("");
  const [collapse, setCollapse] = useState(false);
  const [bookmarkMessage, setBookmarkMessage] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const publicGuide =
    !pack.synthetic && PACK_INDEX.some((m) => packKey(m) === packKey(pack));
  const shareUrl = SITE_ORIGIN + routePathname(pack, routeId);
  const treeRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!focused) return;
    const node = treeRef.current?.querySelector<HTMLElement>(
      `[data-choice-id="${CSS.escape(focused)}"]`,
    );
    // On narrow screens, offscreen steps can change height as they render.
    // A smooth scroll to their estimated offset can land several steps away.
    const narrow = matchMedia("(max-width: 600px)").matches;
    node?.scrollIntoView({
      block: narrow ? "start" : "center",
      behavior:
        narrow || matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
    });
    node?.focus({ preventScroll: true });
  }, [focused]);
  function jump(id: string) {
    setCollapse(false);
    setFocused("");
    requestAnimationFrame(() => setFocused(id));
  }
  const route = pack.routes.find((r) => r.id === routeId)!;
  const path = useMemo(() => guidePath(pack, routeId), [pack, routeId]);
  const position = session ? replay(pack, session).position : undefined;
  const matches = useMemo(
    () => findGuideNodes(path.nodes, search),
    [path, search],
  );
  const savedNode = path.nodes.find(({ choice }) => choice.id === bookmark);
  useImperativeHandle(jumpToReading, () => () => {
    jump(savedNode?.choice.id ?? route.entryChoiceId);
  });
  const collapsible = path.nodes.filter(
    ({ choice }) =>
      session?.events.some((e) => e.choiceId === choice.id) &&
      !(position?.kind === "choice" && position.id === choice.id),
  ).length;
  return (
    <section className="guide" aria-label="路线树">
      <div className="guide-title">
        <div>
          <h2>{route.safeLabel} · 路线树</h2>
          <p>
            {pack.release.label} · {path.nodes.length} 个攻略步骤
          </p>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={alternatives}
            onChange={(e) => setAlternatives(e.target.checked)}
          />
          显示其他选项
        </label>
      </div>
      {publicGuide && (
        <div className="share-guide">
          <button
            className="text-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(shareUrl);
                setShareMessage("攻略链接已复制，不含个人进度。");
              } catch {
                setShareMessage(`无法自动复制，请复制此链接：${shareUrl}`);
              }
            }}
          >
            复制攻略链接
          </button>
          <span role="status">{shareMessage}</span>
        </div>
      )}
      <Suspense fallback={null}>
        <RouteBrief pack={pack} routeId={routeId} onJump={jump} />
      </Suspense>
      <Suspense fallback={null}>
        <SavePlans pack={pack} routeId={routeId} onJump={jump} />
      </Suspense>
      <div className="guide-feedback">
        <Suspense fallback={null}>
          <GuideFeedback pack={pack} routeId={routeId} />
        </Suspense>
        <span>
          跳转 GitHub，需要 GitHub
          账号；提交后公开显示。仅预填攻略信息，不附带本机记录。
        </span>
      </div>
      <p>
        按路线起点和前置条件进入，再依次选择高亮选项。其他目标请在上方切换。
      </p>
      <div className="tree-root">
        {route.requiredEndingIds.length
          ? `前置：${route.requiredEndingIds.map((id) => pack.endings.find((e) => e.id === id)?.safeLabel ?? id).join("、")} → `
          : ""}
        路线起点
      </div>
      {session && (
        <div className="tracking-bar">
          <strong>
            已记录 {session.events.length} 次选择
            {session.completed ? " · 已通关" : ""}
          </strong>
          <button
            className="text-button"
            disabled={!session.events.length}
            onClick={() => save?.(undo(session) as Session)}
          >
            撤销上一步
          </button>
        </div>
      )}
      {position?.kind === "unknown" && (
        <Notice>
          实际选择已偏离本攻略路径，后续未收录。下面仍是从篇章开头出发的目标攻略；请回档后撤销上一步，再继续记录。
        </Notice>
      )}
      <div className="guide-finder" aria-label="定位攻略步骤">
        <label htmlFor="guide-search">查找日期或选项</label>
        <input
          id="guide-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="例如：12/24、求婚"
        />
        {search.trim() && (
          <>
            <p role="status">
              找到 {matches.length} 个步骤；点击结果定位，路线顺序保持不变。
            </p>
            <ul className="guide-results">
              {matches.map(
                (match: {
                  id: string;
                  index: number;
                  locator: string;
                  prompt: string;
                }) => (
                  <li key={match.id}>
                    <button
                      className="text-button"
                      onClick={() => jump(match.id)}
                    >
                      第 {match.index + 1} 步 · {match.locator} · {match.prompt}
                    </button>
                  </li>
                ),
              )}
            </ul>
          </>
        )}
        <div className="guide-shortcuts">
          {savedNode && (
            <button
              className="button secondary"
              onClick={() => jump(savedNode.choice.id)}
            >
              回到阅读书签：{savedNode.choice.locator}
            </button>
          )}
          {position?.kind === "choice" && (
            <button
              className="button secondary"
              onClick={() => jump(position.id)}
            >
              定位当前记录位置
            </button>
          )}
          {collapsible > 0 && (
            <label className="check-label">
              <input
                type="checkbox"
                checked={collapse}
                onChange={(e) => setCollapse(e.target.checked)}
              />
              折叠已记录步骤（{collapsible}）
            </label>
          )}
        </div>
        <p className="small-note">
          阅读书签只标记看到的位置，不代表已选择或通关；保存在当前浏览器，可随备份导出。
        </p>
        <p role="status">{bookmarkMessage}</p>
      </div>
      <ol className="route-tree" ref={treeRef}>
        {path.nodes.map(({ choice, optionId }, i) => {
          const current =
            position?.kind === "choice" && position.id === choice.id;
          const event = session?.events.find((e) => e.choiceId === choice.id);
          return (
            <li
              className={`tree-step ${current ? "current" : ""} ${focused === choice.id ? "located" : ""}`}
              data-choice-id={choice.id}
              tabIndex={-1}
              hidden={collapse && !!event && !current}
              key={choice.id}
            >
              <div className="tree-date">
                <span>{i + 1}</span>
                <strong>{choice.locator}</strong>
                {current && <b>当前记录位置</b>}
                {event && <b>已记录</b>}
              </div>
              <p className="tree-prompt">{choice.prompt}</p>
              {onBookmark && (
                <button
                  className="text-button reading-bookmark"
                  aria-pressed={bookmark === choice.id}
                  onClick={() => {
                    if (onBookmark(choice.id))
                      setBookmarkMessage(
                        `已保存阅读书签：第 ${i + 1} 步 · ${choice.locator}`,
                      );
                  }}
                >
                  {bookmark === choice.id ? "阅读书签在这里" : "标记读到这里"}
                </button>
              )}
              <Suspense fallback={null}>
                <GuideFeedback
                  pack={pack}
                  routeId={routeId}
                  choiceId={choice.id}
                />
              </Suspense>
              <Suspense fallback={null}>
                <StepEvidence
                  pack={pack}
                  routeId={routeId}
                  choiceId={choice.id}
                />
              </Suspense>
              {choice.optionsComplete === false && (
                <p className="small-note">
                  仅列出已核对的目标选项，请按含义对照游戏。
                </p>
              )}
              <div
                className={`tree-branches ${alternatives ? "" : "only-target"}`}
              >
                {choice.options.map(
                  (
                    option: Pack["choices"][number]["options"][number],
                    index: number,
                  ) =>
                    (alternatives || option.id === optionId) && (
                      <div
                        key={option.id}
                        className={`tree-option ${option.id === optionId ? "target-option" : "other-option"}`}
                      >
                        <span className="branch-label">
                          {option.id === optionId
                            ? "按此路径选择"
                            : option.next.kind === "ending" &&
                                option.next.id === path.destination.id
                              ? "也可到达此结局"
                              : "其他选法 · 不在当前路径展开"}
                        </span>
                        <strong>
                          {choice.kind !== "instruction" &&
                          choice.orderKnown !== false
                            ? `第 ${index + 1} 项：`
                            : ""}
                          {option.text}
                        </strong>
                        {event?.optionId === option.id && (
                          <small>你的选择</small>
                        )}
                        {current && !session?.completed && (
                          <button
                            className="button secondary"
                            onClick={() =>
                              save?.(
                                recordChoice(
                                  pack,
                                  session!,
                                  option.id,
                                ) as Session,
                              )
                            }
                          >
                            {choice.kind === "instruction"
                              ? "我已完成这一步"
                              : choice.orderKnown === false
                                ? `我选择了：${option.text}`
                                : `我在游戏中选了第 ${index + 1} 项`}
                          </button>
                        )}
                      </div>
                    ),
                )}
              </div>
              {choice.skipTo && (
                <p className="small-note">
                  不同周目下可能不出现此选择；以游戏实际画面为准。
                  {current && (
                    <button
                      className="text-button"
                      onClick={() => {
                        if (window.confirm("确认游戏中没有出现此选择？"))
                          save?.(skipChoice(pack, session!) as Session);
                      }}
                    >
                      这一步未出现，跳过记录
                    </button>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <div className="tree-ending">
        {path.destination.kind === "ending"
          ? `目标结局：${pack.endings.find((e) => e.id === path.destination.id)?.safeLabel}`
          : "后续规则不足，无法展开完整路线"}
        {position?.kind === "ending" && !session?.completed && (
          <>
            <p>选项已记录完，实际看到结局后再确认通关。</p>
            <button className="button primary" onClick={complete}>
              我已在游戏中通关
            </button>
          </>
        )}
      </div>
    </section>
  );
}
function PlayView({
  library,
  bookmarkRoute,
  pack,
  session,
  save,
  complete,
  back,
}: {
  pack: Pack;
  session: Session;
  save: (s: Session) => boolean;
  complete: () => void;
  back: () => void;
  notify: (s: string) => void;
  library: Library;
  bookmarkRoute: (pack: Pack, routeId: string, choiceId: string) => boolean;
}) {
  return (
    <>
      <button className="back-link" onClick={back}>
        <ArrowLeft size={16} />
        返回篇章与结局选择
      </button>
      <GuideTree
        pack={pack}
        routeId={session.routeId}
        bookmark={
          library.bookmarks?.find(
            (b) => b.packKey === packKey(pack) && b.routeId === session.routeId,
          )?.choiceId
        }
        onBookmark={(choiceId) =>
          bookmarkRoute(pack, session.routeId, choiceId)
        }
        session={session}
        save={save}
        complete={complete}
      />
      <SourceDetails pack={pack} />
    </>
  );
}
