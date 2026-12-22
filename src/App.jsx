import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Film,
  Tv,
  Trophy,
  BookOpen,
  BarChart3,
  Users,
  Search,
  Plus,
  Star,
  Calendar,
  Eye,
  Trash2,
  X,
  Crown,
  UserMinus,
  Copy,
  Check,
  Sparkles,
  TrendingUp,
  AlertCircle,
  Cloud,
  Edit3,
  LogIn,
  LogOut,
  User,
  Mail,
  Lock,
  Layers,
  Tag,
  ArrowUpRight,
  ArrowDownRight,
  Scale,
  Folder,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  collection,
  query,
  where,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import {
  isFirebaseConfigured,
  auth,
  db,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from './firebase';
import {
  MCU_MOVIES,
  MCU_SERIES_SEASONS,
  NON_MCU_MOVIES,
  NON_MCU_SERIES_SEASONS,
  ALL_TITLES,
  CONTEXT_OPTIONS as BASE_CONTEXT_OPTIONS,
  QUICK_TAGS as BASE_QUICK_TAGS,
} from './data/mcuMovies';
import marvelLogo from './logo.png';

const CONTEXT_OPTIONS = Array.from(new Set([...BASE_CONTEXT_OPTIONS, 'Autre']));
const QUICK_TAGS = Array.from(new Set([...BASE_QUICK_TAGS, 'Overrated', 'Underrated']));

const LOCAL_STORAGE_KEY = 'marvelvault_data_v1';
const POSTER_CACHE_KEY = 'marvelvault_posters_v1';

const SHORT_FRANCHISE = {
  'MCU': 'MCU',
  'Disney+': 'Disney+',
  'Marvel Animation': 'Anim MCU',
  'Spéciaux MCU': 'Spécial',
  'Defenders': 'Defenders',
  'Spider-Man (Raimi)': 'Raimi',
  'Amazing Spider-Man': 'TASM',
  'Spider-Verse': 'Spider-Verse',
  'Sony SSU': 'Sony',
  'X-Men (Fox)': 'X-Men',
  '4 Fantastiques (Fox)': 'F4 Fox',
  'Classiques & Knights': 'Legacy',
  "X-Men '97": "X-Men '97",
  'ABC / Hulu / Freeform': 'ABC/Hulu',
  'Mutants (FX / Fox)': 'FX/Fox',
  'Animation Hulu & Sony TV': 'Hulu/Sony',
};

const MCU_ALL_ITEMS = [...MCU_MOVIES, ...MCU_SERIES_SEASONS];
const NON_MCU_ALL_ITEMS = [...NON_MCU_MOVIES, ...NON_MCU_SERIES_SEASONS];

function generateGroupCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'MCU-';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function getMovieAverage(viewings) {
  if (!viewings || viewings.length === 0) return null;
  const sum = viewings.reduce((acc, v) => acc + Number(v.rating || 0), 0);
  return Math.round((sum / viewings.length) * 10) / 10;
}

function formatRating(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return Number(val).toFixed(1).replace(/\.0$/, '');
}

function computeSetStats(items, viewingsMap) {
  const seenItems = [];
  let totalViewings = 0;
  const allRatings = [];

  for (const item of items) {
    const list = viewingsMap[item.id] || [];
    if (list.length > 0) {
      const avg = getMovieAverage(list);
      seenItems.push({ ...item, viewings: list, avg });
      totalViewings += list.length;
      for (const v of list) {
        allRatings.push(Number(v.rating || 0));
      }
    }
  }

  const avg =
    allRatings.length > 0
      ? Math.round((allRatings.reduce((a, b) => a + b, 0) / allRatings.length) * 10) / 10
      : null;

  // Item-level average (so a film watched 5x doesn't skew 5x more than a film watched 1x)
  const itemAvg =
    seenItems.length > 0
      ? Math.round((seenItems.reduce((a, b) => a + b.avg, 0) / seenItems.length) * 10) / 10
      : null;

  const mostRewatched = [...seenItems]
    .sort((a, b) => b.viewings.length - a.viewings.length || b.avg - a.avg)
    .slice(0, 5);

  const sortedByAvg = [...seenItems].sort((a, b) => b.avg - a.avg || b.viewings.length - a.viewings.length);
  const top3 = sortedByAvg.slice(0, 3);
  const bottom3 = sortedByAvg.length >= 4 ? [...sortedByAvg].reverse().slice(0, 3) : [];

  return {
    seenCount: seenItems.length,
    totalCount: items.length,
    pct: Math.round((seenItems.length / Math.max(1, items.length)) * 100),
    totalViewings,
    avg,
    itemAvg,
    mostRewatched,
    top3,
    bottom3,
    seenItems,
  };
}

function computeSeriesGroups(seriesItems, viewingsMap) {
  const bySeries = {};
  for (const item of seriesItems) {
    if (!item.seriesId || item.isSpecial) continue;
    if (!bySeries[item.seriesId]) {
      bySeries[item.seriesId] = {
        seriesId: item.seriesId,
        seriesTitle: item.seriesTitle || item.title,
        franchise: item.franchise,
        seasons: [],
      };
    }
    const list = viewingsMap[item.id] || [];
    bySeries[item.seriesId].seasons.push({
      id: item.id,
      season: item.season || 1,
      year: item.year,
      avg: getMovieAverage(list),
      views: list.length,
    });
  }

  return Object.values(bySeries)
    .filter((s) => s.seasons.length > 1)
    .map((s) => {
      const sortedSeasons = [...s.seasons].sort((a, b) => a.season - b.season);
      const seenSeasons = sortedSeasons.filter((x) => x.avg !== null);
      const avg =
        seenSeasons.length > 0
          ? Math.round((seenSeasons.reduce((a, b) => a + b.avg, 0) / seenSeasons.length) * 10) / 10
          : null;
      return {
        ...s,
        seasons: sortedSeasons,
        seenCount: seenSeasons.length,
        totalCount: sortedSeasons.length,
        avg,
      };
    })
    .sort((a, b) => {
      if (a.avg === null && b.avg === null) return b.totalCount - a.totalCount;
      if (a.avg === null) return 1;
      if (b.avg === null) return -1;
      return b.avg - a.avg;
    });
}

function getItemBadgeLabel(item) {
  if (item.category === 'mcu-movie') return `Phase ${item.phase}`;
  if (item.category === 'mcu-series') {
    if (item.isSpecial) return 'Spécial';
    if (item.phase === 'Defenders') return `Def. · S${item.season}`;
    return `P${item.phase} · S${item.season}`;
  }
  const short = SHORT_FRANCHISE[item.franchise] || item.franchise;
  if (item.type === 'series' && item.season) return `${short} · S${item.season}`;
  return short;
}

function getItemBreadcrumb(item) {
  if (item.category === 'mcu-movie') return `Film MCU · Phase ${item.phase} · ${item.year}`;
  if (item.category === 'mcu-series') {
    if (item.isSpecial) return `Spécial MCU · Phase ${item.phase} · ${item.year}`;
    if (item.phase === 'Defenders') return `Série MCU (Defenders) · Saison ${item.season} · ${item.year}`;
    return `Série MCU (${item.franchise}) · Phase ${item.phase} · Saison ${item.season} · ${item.year}`;
  }
  if (item.category === 'non-mcu-movie') return `Film Hors-MCU · ${item.franchise} · ${item.year}`;
  return `Série Hors-MCU · ${item.franchise} · Saison ${item.season} · ${item.year}`;
}

function getItemShortCategory(item) {
  if (item.category === 'mcu-movie') return `Film MCU · P${item.phase}`;
  if (item.category === 'mcu-series') return item.isSpecial ? 'Spécial MCU' : `Série MCU · ${item.franchise}`;
  if (item.category === 'non-mcu-movie') return `Hors-MCU · ${item.franchise}`;
  return `Série Hors-MCU · ${item.franchise}`;
}

function translateAuthError(code) {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Cette adresse courriel est déjà utilisée.';
    case 'auth/invalid-email':
      return 'Adresse courriel invalide.';
    case 'auth/weak-password':
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Courriel ou mot de passe incorrect.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessaie dans quelques minutes.';
    default:
      return 'Erreur de connexion. Vérifie tes informations.';
  }
}

function RatingBadge({ value, size = 'md' }) {
  if (value === null || value === undefined) return null;
  const color =
    value >= 8.5
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : value >= 7
      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
      : value >= 5
      ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
      : 'bg-red-500/20 text-red-300 border-red-500/40';

  const sizing =
    size === 'lg'
      ? 'text-base px-3 py-1 font-bold'
      : size === 'sm'
      ? 'text-xs px-1.5 py-0.5 font-semibold'
      : 'text-xs px-2 py-0.5 font-bold';

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border ${color} ${sizing}`}>
      <Star className="w-3 h-3 fill-current" />
      {formatRating(value)}/10
    </span>
  );
}

function StatKpiCard({ label, value, sub, accent = 'text-zinc-100' }) {
  return (
    <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
      <p className="text-xs text-zinc-400">{label}</p>
      <p className={`text-2xl font-black mt-1 ${accent}`}>
        {value} {sub && <span className="text-sm text-zinc-500 font-bold">{sub}</span>}
      </p>
    </div>
  );
}

function ProgressBarRow({ label, meta, valueText, pct, gradient = 'from-red-600 to-amber-500' }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between items-baseline gap-2 text-xs">
        <span className="font-medium truncate">
          {label} {meta && <span className="text-zinc-500">{meta}</span>}
        </span>
        <span className="font-bold text-zinc-200 shrink-0">{valueText}</span>
      </div>
      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
        <div
          className={`h-full bg-gradient-to-r ${gradient} rounded-full transition-all duration-500`}
          style={{ width: `${Math.max(0, Math.min(100, pct || 0))}%` }}
        />
      </div>
    </div>
  );
}

function RatingEvolutionChart({ viewings }) {
  if (!viewings || viewings.length < 2) return null;
  const sorted = [...viewings].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const width = 420;
  const height = 130;
  const padX = 28;
  const padY = 18;

  const points = sorted.map((v, idx) => {
    const x =
      sorted.length === 1
        ? width / 2
        : padX + (idx / (sorted.length - 1)) * (width - padX * 2);
    const y = height - padY - ((v.rating - 0) / 10) * (height - padY * 2);
    return { x, y, rating: v.rating, date: v.date, index: idx + 1 };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
          <TrendingUp className="w-3.5 h-3.5 text-red-500" />
          Évolution de ta note ({sorted.length} visionnements)
        </span>
        <span className="text-xs text-zinc-400">
          Min {Math.min(...sorted.map((s) => s.rating))} · Max {Math.max(...sorted.map((s) => s.rating))}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-32 overflow-visible">
        {[2, 5, 8, 10].map((val) => {
          const y = height - padY - (val / 10) * (height - padY * 2);
          return (
            <g key={val}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#27272a" strokeDasharray="3 3" />
              <text x={4} y={y + 3} fontSize="9" fill="#71717a">
                {val}
              </text>
            </g>
          );
        })}
        <polyline
          fill="none"
          stroke="#ef4444"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {points.map((p) => (
          <g key={p.index}>
            <circle cx={p.x} cy={p.y} r="4.5" fill="#09090b" stroke="#ef4444" strokeWidth="2.5" />
            <text x={p.x} y={p.y - 9} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#f4f4f5">
              {formatRating(p.rating)}
            </text>
            <text x={p.x} y={height - 2} textAnchor="middle" fontSize="9" fill="#a1a1aa">
              #{p.index}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('catalogue');
  const [authUser, setAuthUser] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);

  // Auth modal state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register' | 'reset'
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [stayLoggedIn, setStayLoggedIn] = useState(true);

  // User data
  const [profileName, setProfileName] = useState('Fan MCU');
  const [viewingsByMovie, setViewingsByMovie] = useState({});
  const [groupCode, setGroupCode] = useState('');

  // Group data (from Firestore)
  const [groupData, setGroupData] = useState(null);
  const [groupMembers, setGroupMembers] = useState([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [confirmingKickId, setConfirmingKickId] = useState(null);
  const [viewingFriendId, setViewingFriendId] = useState(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [groupError, setGroupError] = useState('');

  // Wikipedia poster cache (supports both wiki slug keys & legacy item.id keys)
  const [wikiPosters, setWikiPosters] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(POSTER_CACHE_KEY) || '{}');
    } catch {
      return {};
    }
  });

  // Catalogue Filters
  const [catalogCategory, setCatalogCategory] = useState('mcu-movie'); // 'mcu-movie' | 'mcu-series' | 'non-mcu-movie' | 'non-mcu-series' | 'all'
  const [searchQuery, setSearchQuery] = useState('');
  const [subFilter, setSubFilter] = useState('all'); // phase / franchise / type filter
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('release');

  // Ranking filter
  const [rankingScope, setRankingScope] = useState('mcu-movie');

  // Journal filter
  const [journalScope, setJournalScope] = useState('all');

  // Stats sub-tab
  const [statsView, setStatsView] = useState('mcu-movies'); // 'mcu-movies' | 'mcu-full' | 'non-mcu' | 'insights'
  const [nonMcuStatsScope, setNonMcuStatsScope] = useState('all'); // 'all' | 'movies' | 'series'

  // Modals
  const [selectedMovieId, setSelectedMovieId] = useState(null);
  const [selectedSeriesId, setSelectedSeriesId] = useState(null);

  // Viewing form inside Movie/Series Modal
  const [editingViewingId, setEditingViewingId] = useState(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState(null);
  const [newRating, setNewRating] = useState(8);
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newDateUnknown, setNewDateUnknown] = useState(false);
  const [newContext, setNewContext] = useState('Maison (Solo)');
  const [newNotes, setNewNotes] = useState('');
  const [newTags, setNewTags] = useState([]);

  const hasLoadedInitial = useRef(false);
  const userId = authUser?.uid || null;

  // Reset contextual sub-filter when switching category pill
  useEffect(() => {
    setSubFilter('all');
  }, [catalogCategory]);

  // Close open modals with Escape key
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (selectedMovieId) {
          setSelectedMovieId(null);
          setSelectedSeriesId(null);
        } else if (selectedSeriesId) {
          setSelectedSeriesId(null);
        } else if (showAuthModal) {
          setShowAuthModal(false);
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMovieId, selectedSeriesId, showAuthModal]);

  // 1. Load localStorage first for instant render (when not logged in)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || 'null');
      if (saved) {
        if (saved.profileName) setProfileName(saved.profileName);
        if (saved.viewingsByMovie) setViewingsByMovie(saved.viewingsByMovie);
        if (saved.groupCode) setGroupCode(saved.groupCode);
      }
    } catch {
      // ignore
    }
    hasLoadedInitial.current = true;
  }, []);

  // 2. Firebase Email/Password Auth listener + User Doc sync
  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) return;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (user && !user.isAnonymous) {
        setAuthUser(user);
        try {
          const userRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const data = snap.data();
            setProfileName(data.profileName || user.displayName || 'Fan MCU');
            setViewingsByMovie(data.viewingsByMovie || {});
            setGroupCode(data.groupCode || '');
          } else {
            const initialName = user.displayName || profileName || 'Fan MCU';
            setProfileName(initialName);
            await setDoc(
              userRef,
              {
                profileName: initialName,
                email: user.email || '',
                viewingsByMovie,
                groupCode: '',
                updatedAt: Date.now(),
              },
              { merge: true }
            );
          }
          setCloudReady(true);
        } catch (err) {
          console.error('Erreur chargement Firestore:', err);
        }
      } else {
        setAuthUser(null);
        setCloudReady(false);
        setGroupData(null);
        setGroupMembers([]);
        setViewingFriendId(null);
      }
    });

    return () => unsubAuth();
  }, []);

  // 3. Persist changes to localStorage & Firestore
  useEffect(() => {
    if (!hasLoadedInitial.current) return;
    const payload = {
      profileName,
      viewingsByMovie,
      groupCode,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }

    if (isFirebaseConfigured && db && userId && cloudReady) {
      const userRef = doc(db, 'users', userId);
      setDoc(userRef, payload, { merge: true }).catch((err) =>
        console.error('Erreur sauvegarde Firestore:', err)
      );
    }
  }, [profileName, viewingsByMovie, groupCode, userId, cloudReady]);

  // 4a. Listen to Group Document in real time
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !groupCode || !userId) {
      setGroupData(null);
      return;
    }
    const groupRef = doc(db, 'groups', groupCode);
    const unsub = onSnapshot(
      groupRef,
      (snap) => {
        if (!snap.exists()) {
          setGroupData(null);
          return;
        }
        const data = snap.data();
        setGroupData(data);
        if (Array.isArray(data.members) && !data.members.includes(userId)) {
          setGroupCode('');
          setViewingFriendId(null);
          setGroupError('Tu as été retiré de ce groupe par le chef.');
        }
      },
      (err) => {
        console.error('Erreur écoute document groupe:', err);
      }
    );
    return () => unsub();
  }, [groupCode, userId]);

  // 4b. Listen to Group Members in real time
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !groupCode || !userId) {
      setGroupMembers([]);
      return;
    }
    const q = query(collection(db, 'users'), where('groupCode', '==', groupCode));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const members = [];
        snapshot.forEach((docSnap) => {
          members.push({ uid: docSnap.id, ...docSnap.data() });
        });
        setGroupMembers(members);
      },
      (err) => {
        console.error('Erreur écoute groupe:', err);
      }
    );
    return () => unsub();
  }, [groupCode, userId]);

  // 5. Fetch Wikipedia posters in parallel batches, deduplicated by wiki slug
  useEffect(() => {
    let cancelled = false;
    const uniqueMissingSlugs = [];
    const seen = new Set();

    for (const item of ALL_TITLES) {
      if (!item.wiki || seen.has(item.wiki)) continue;
      seen.add(item.wiki);
      if (!wikiPosters[item.wiki] && !wikiPosters[item.id]) {
        uniqueMissingSlugs.push(item.wiki);
      }
    }

    if (uniqueMissingSlugs.length === 0) return;

    async function fetchPosters() {
      const batchSize = 6;
      const accumulated = {};

      for (let i = 0; i < uniqueMissingSlugs.length; i += batchSize) {
        if (cancelled) break;
        const batch = uniqueMissingSlugs.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (slug) => {
            try {
              const res = await fetch(
                `https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`
              );
              if (res.ok) {
                const data = await res.json();
                const imgUrl = data.thumbnail?.source || data.originalimage?.source;
                if (imgUrl) {
                  accumulated[slug] = imgUrl;
                }
              }
            } catch {
              // ignore network errors
            }
          })
        );

        if (!cancelled && Object.keys(accumulated).length > 0) {
          setWikiPosters((prev) => {
            const next = { ...prev, ...accumulated };
            try {
              localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(next));
            } catch {
              // ignore storage quota errors
            }
            return next;
          });
        }
      }
    }

    fetchPosters();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auth handlers
  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    if (!isFirebaseConfigured || !auth) {
      setAuthError('Firebase non configuré.');
      return;
    }

    setAuthLoading(true);
    try {
      if (authMode !== 'reset') {
        await setPersistence(
          auth,
          stayLoggedIn ? browserLocalPersistence : browserSessionPersistence
        );
      }
      if (authMode === 'register') {
        const cleanName = authUsername.trim();
        if (cleanName.length < 2) {
          setAuthError("Choisis un nom d'utilisateur d'au moins 2 caractères.");
          setAuthLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, authEmail.trim(), authPassword);
        await updateProfile(cred.user, { displayName: cleanName });
        setProfileName(cleanName);
        if (db) {
          await setDoc(
            doc(db, 'users', cred.user.uid),
            {
              profileName: cleanName,
              email: authEmail.trim(),
              viewingsByMovie,
              groupCode: '',
              updatedAt: Date.now(),
            },
            { merge: true }
          );
        }
        setShowAuthModal(false);
        setAuthEmail('');
        setAuthPassword('');
        setAuthUsername('');
      } else if (authMode === 'login') {
        await signInWithEmailAndPassword(auth, authEmail.trim(), authPassword);
        setShowAuthModal(false);
        setAuthEmail('');
        setAuthPassword('');
      } else if (authMode === 'reset') {
        await sendPasswordResetEmail(auth, authEmail.trim());
        setAuthSuccess('Un courriel de réinitialisation a été envoyé ! Vérifie ta boîte de réception.');
      }
    } catch (err) {
      setAuthError(translateAuthError(err.code));
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    if (!auth) return;
    await signOut(auth);
    setGroupCode('');
    setGroupMembers([]);
    setViewingFriendId(null);
  }

  const allMovies = ALL_TITLES;

  // Filter members to only those still in the group's official members list
  const activeGroupMembers = useMemo(() => {
    if (!groupData || !Array.isArray(groupData.members)) return groupMembers;
    return groupMembers.filter((m) => groupData.members.includes(m.uid));
  }, [groupMembers, groupData]);

  const isGroupLeader = Boolean(groupData && userId && groupData.createdBy === userId);

  const activeFriend = useMemo(() => {
    if (!viewingFriendId) return null;
    return activeGroupMembers.find((m) => m.uid === viewingFriendId) || null;
  }, [viewingFriendId, activeGroupMembers]);

  const activeViewingsMap = activeFriend
    ? activeFriend.viewingsByMovie || {}
    : viewingsByMovie;

  // Helper to get items matching a scope key
  function getItemsByScope(scope) {
    if (scope === 'mcu-movie') return MCU_MOVIES;
    if (scope === 'mcu-series') return MCU_SERIES_SEASONS;
    if (scope === 'mcu-full') return MCU_ALL_ITEMS;
    if (scope === 'non-mcu-movie') return NON_MCU_MOVIES;
    if (scope === 'non-mcu-series') return NON_MCU_SERIES_SEASONS;
    if (scope === 'non-mcu-all') return NON_MCU_ALL_ITEMS;
    return ALL_TITLES;
  }

  // Group averages per item
  const groupAveragesByMovie = useMemo(() => {
    if (activeGroupMembers.length === 0) return {};
    const result = {};
    for (const item of ALL_TITLES) {
      const memberAverages = [];
      for (const member of activeGroupMembers) {
        const avg = getMovieAverage(member.viewingsByMovie?.[item.id]);
        if (avg !== null) memberAverages.push(avg);
      }
      if (memberAverages.length > 0) {
        const sum = memberAverages.reduce((a, b) => a + b, 0);
        result[item.id] = {
          avg: Math.round((sum / memberAverages.length) * 10) / 10,
          count: memberAverages.length,
          min: Math.min(...memberAverages),
          max: Math.max(...memberAverages),
          spread: Math.round((Math.max(...memberAverages) - Math.min(...memberAverages)) * 10) / 10,
        };
      }
    }
    return result;
  }, [activeGroupMembers]);

  // Sub-filter options dynamic per catalogCategory
  const subFilterOptions = useMemo(() => {
    if (catalogCategory === 'mcu-movie') {
      return [
        { value: 'all', label: 'Toutes les phases' },
        ...[1, 2, 3, 4, 5, 6].map((p) => ({ value: `phase-${p}`, label: `Phase ${p}` })),
        { value: 'saga-Infinity', label: "Saga de l'Infini" },
        { value: 'saga-Multiverse', label: 'Saga du Multivers' },
      ];
    }
    if (catalogCategory === 'mcu-series') {
      return [
        { value: 'all', label: 'Tout (Disney+, Anim, Defenders)' },
        { value: 'phase-4', label: 'Phase 4' },
        { value: 'phase-5', label: 'Phase 5' },
        { value: 'phase-6', label: 'Phase 6' },
        { value: 'fr-Disney+', label: 'Disney+ Live-Action' },
        { value: 'fr-Marvel Animation', label: 'Marvel Animation' },
        { value: 'fr-Spéciaux MCU', label: 'Spéciaux MCU' },
        { value: 'fr-Defenders', label: 'Saga Defenders (Netflix)' },
      ];
    }
    if (catalogCategory === 'non-mcu-movie') {
      const franchises = Array.from(new Set(NON_MCU_MOVIES.map((m) => m.franchise)));
      return [
        { value: 'all', label: 'Toutes les franchises' },
        ...franchises.map((f) => ({ value: `fr-${f}`, label: f })),
      ];
    }
    if (catalogCategory === 'non-mcu-series') {
      const franchises = Array.from(new Set(NON_MCU_SERIES_SEASONS.map((m) => m.franchise)));
      return [
        { value: 'all', label: 'Toutes les franchises' },
        ...franchises.map((f) => ({ value: `fr-${f}`, label: f })),
      ];
    }
    return [
      { value: 'all', label: 'Tout univers / type' },
      { value: 'uni-mcu', label: 'MCU complet (Films + Séries)' },
      { value: 'uni-non-mcu', label: 'Hors-MCU complet' },
      { value: 'type-movie', label: 'Films seulement' },
      { value: 'type-series', label: 'Séries & Spéciaux seulement' },
    ];
  }, [catalogCategory]);

  // Pre-group all non-special series seasons by seriesId
  const allSeasonsBySeriesId = useMemo(() => {
    const map = {};
    for (const item of ALL_TITLES) {
      if (item.seriesId && !item.isSpecial) {
        if (!map[item.seriesId]) map[item.seriesId] = [];
        map[item.seriesId].push(item);
      }
    }
    for (const sid of Object.keys(map)) {
      map[sid].sort((a, b) => (a.season || 0) - (b.season || 0));
    }
    return map;
  }, []);

  // Unique card counts per category pill (so multi-season series count as 1 folder)
  const categoryCardCounts = useMemo(() => {
    const countUnique = (items) => {
      const seen = new Set();
      for (const item of items) {
        seen.add(item.seriesId && !item.isSpecial ? `series:${item.seriesId}` : item.id);
      }
      return seen.size;
    };
    return {
      'mcu-movie': countUnique(MCU_MOVIES),
      'mcu-series': countUnique(MCU_SERIES_SEASONS),
      'non-mcu-movie': countUnique(NON_MCU_MOVIES),
      'non-mcu-series': countUnique(NON_MCU_SERIES_SEASONS),
      'all': countUnique(ALL_TITLES),
    };
  }, []);

  // Helper to compute summary metrics for a multi-season series folder
  function computeSeriesFolderMetrics(seasons) {
    let seenCount = 0;
    let totalViewings = 0;
    let hasRewatch = false;
    const seasonAvgs = [];
    const groupSeasonAvgs = [];
    let minYear = Infinity;
    let maxYear = -Infinity;

    for (const s of seasons) {
      const vList = activeViewingsMap[s.id] || [];
      if (vList.length > 0) {
        seenCount++;
        totalViewings += vList.length;
        if (vList.length >= 2) hasRewatch = true;
        const avg = getMovieAverage(vList);
        if (avg !== null) seasonAvgs.push(avg);
      }
      const gAvg = groupAveragesByMovie[s.id];
      if (gAvg && typeof gAvg.avg === 'number') {
        groupSeasonAvgs.push(gAvg.avg);
      }
      if (s.year < minYear) minYear = s.year;
      if (s.year > maxYear) maxYear = s.year;
    }

    const avg =
      seasonAvgs.length > 0
        ? Math.round((seasonAvgs.reduce((a, b) => a + b, 0) / seasonAvgs.length) * 10) / 10
        : null;
    const groupAvg =
      groupSeasonAvgs.length > 0
        ? Math.round((groupSeasonAvgs.reduce((a, b) => a + b, 0) / groupSeasonAvgs.length) * 10) / 10
        : null;
    const yearLabel = minYear === maxYear ? String(minYear) : `${minYear}–${maxYear}`;

    return {
      seenCount,
      totalCount: seasons.length,
      totalViewings,
      hasRewatch,
      avg,
      groupAvg,
      minYear,
      maxYear,
      yearLabel,
      isComplete: seenCount === seasons.length && seasons.length > 0,
    };
  }

  // Filtered, grouped (series folders) & sorted Catalogue cards
  const catalogCards = useMemo(() => {
    const base = getItemsByScope(catalogCategory);
    const matchingItems = base.filter((m) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = m.title.toLowerCase().includes(q);
        const matchSeries = (m.seriesTitle || '').toLowerCase().includes(q);
        const matchFranchise = (m.franchise || '').toLowerCase().includes(q);
        const matchYear = String(m.year).includes(q);
        if (!matchTitle && !matchSeries && !matchFranchise && !matchYear) return false;
      }
      if (subFilter !== 'all') {
        if (subFilter.startsWith('phase-')) {
          if (String(m.phase) !== subFilter.replace('phase-', '')) return false;
        } else if (subFilter.startsWith('saga-')) {
          if (m.saga !== subFilter.replace('saga-', '')) return false;
        } else if (subFilter.startsWith('fr-')) {
          if (m.franchise !== subFilter.replace('fr-', '')) return false;
        } else if (subFilter.startsWith('uni-')) {
          if (m.universe !== subFilter.replace('uni-', '')) return false;
        } else if (subFilter === 'type-movie') {
          if (m.type !== 'movie') return false;
        } else if (subFilter === 'type-series') {
          if (m.type === 'movie') return false;
        }
      }
      return true;
    });

    const seenKeys = new Set();
    const cards = [];

    for (const item of matchingItems) {
      const isMultiSeries =
        item.seriesId && !item.isSpecial && (allSeasonsBySeriesId[item.seriesId]?.length || 0) > 1;

      if (isMultiSeries) {
        const key = `series:${item.seriesId}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const seasons = allSeasonsBySeriesId[item.seriesId];
        const metrics = computeSeriesFolderMetrics(seasons);

        if (statusFilter === 'seen' && metrics.seenCount === 0) continue;
        if (statusFilter === 'unseen' && metrics.seenCount === metrics.totalCount) continue;
        if (statusFilter === 'rewatched' && !metrics.hasRewatch) continue;

        cards.push({
          key,
          isSeriesFolder: true,
          seriesId: item.seriesId,
          title: item.seriesTitle || item.title,
          franchise: item.franchise,
          category: item.category,
          type: 'series',
          gradient: seasons[0].gradient,
          coverItem: seasons[0],
          seasons,
          ...metrics,
        });
      } else {
        const vList = activeViewingsMap[item.id] || [];
        if (statusFilter === 'seen' && vList.length === 0) continue;
        if (statusFilter === 'unseen' && vList.length > 0) continue;
        if (statusFilter === 'rewatched' && vList.length < 2) continue;

        const avg = getMovieAverage(vList);
        const gAvgObj = groupAveragesByMovie[item.id];
        const cleanTitle =
          !item.isSpecial && item.type === 'series' && item.seriesTitle
            ? item.seriesTitle
            : item.title;

        cards.push({
          key: item.id,
          isSeriesFolder: false,
          movie: item,
          title: cleanTitle,
          franchise: item.franchise,
          category: item.category,
          type: item.type,
          gradient: item.gradient,
          coverItem: item,
          avg,
          groupAvg: gAvgObj ? gAvgObj.avg : null,
          totalViewings: vList.length,
          minYear: item.year,
          maxYear: item.year,
          yearLabel: String(item.year),
        });
      }
    }

    return cards.sort((a, b) => {
      if (sortBy === 'rating-desc') {
        return (b.avg ?? -1) - (a.avg ?? -1);
      }
      if (sortBy === 'views-desc') {
        return b.totalViewings - a.totalViewings;
      }
      if (sortBy === 'year-desc') return b.maxYear - a.maxYear;
      if (sortBy === 'year-asc') return a.minYear - b.minYear;
      return 0;
    });
  }, [catalogCategory, searchQuery, subFilter, statusFilter, sortBy, activeViewingsMap, groupAveragesByMovie, allSeasonsBySeriesId]);

  // Ranked items for Classement Top
  const rankedMovies = useMemo(() => {
    const scopeItems = getItemsByScope(rankingScope);
    return scopeItems
      .map((m) => ({
        ...m,
        viewings: activeViewingsMap[m.id] || [],
        avg: getMovieAverage(activeViewingsMap[m.id]),
      }))
      .filter((m) => m.avg !== null)
      .sort((a, b) => {
        if (b.avg !== a.avg) return b.avg - a.avg;
        return b.viewings.length - a.viewings.length;
      });
  }, [rankingScope, activeViewingsMap]);

  // Chronological journal
  const journalEntries = useMemo(() => {
    const scopeItems = getItemsByScope(journalScope);
    const entries = [];
    for (const m of scopeItems) {
      const list = activeViewingsMap[m.id] || [];
      list.forEach((v, idx) => {
        entries.push({ ...v, movie: m, watchNumber: idx + 1 });
      });
    }
    return entries.sort((a, b) => {
      if (a.date && b.date) return b.date.localeCompare(a.date);
      if (a.date && !b.date) return -1;
      if (!a.date && b.date) return 1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [journalScope, activeViewingsMap]);

  // Group feed
  const groupFeed = useMemo(() => {
    const entries = [];
    for (const member of activeGroupMembers) {
      const map = member.viewingsByMovie || {};
      for (const [movieId, list] of Object.entries(map)) {
        const movie = ALL_TITLES.find((m) => m.id === movieId);
        if (!movie) continue;
        list.forEach((v) => {
          entries.push({
            ...v,
            movie,
            memberName: member.profileName || 'Anonyme',
            memberId: member.uid,
          });
        });
      }
    }
    return entries.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 40);
  }, [activeGroupMembers]);

  // Comprehensive Statistics
  const stats = useMemo(() => {
    const mcuMovies = computeSetStats(MCU_MOVIES, activeViewingsMap);
    const mcuSeries = computeSetStats(MCU_SERIES_SEASONS, activeViewingsMap);
    const mcuFull = computeSetStats(MCU_ALL_ITEMS, activeViewingsMap);
    const nonMcuMovies = computeSetStats(NON_MCU_MOVIES, activeViewingsMap);
    const nonMcuSeries = computeSetStats(NON_MCU_SERIES_SEASONS, activeViewingsMap);
    const nonMcuFull = computeSetStats(NON_MCU_ALL_ITEMS, activeViewingsMap);
    const global = computeSetStats(ALL_TITLES, activeViewingsMap);

    // MCU Movies by Phase (1..6)
    const mcuMoviesByPhase = [1, 2, 3, 4, 5, 6].map((phase) => {
      const items = MCU_MOVIES.filter((m) => m.phase === phase);
      const s = computeSetStats(items, activeViewingsMap);
      return { phase, label: `Phase ${phase}`, seen: s.seenCount, total: s.totalCount, avg: s.itemAvg, pct: s.pct };
    });

    // MCU Movies Infinity vs Multiverse
    const infinitySaga = computeSetStats(MCU_MOVIES.filter((m) => m.saga === 'Infinity'), activeViewingsMap);
    const multiverseMoviesSaga = computeSetStats(MCU_MOVIES.filter((m) => m.saga === 'Multiverse'), activeViewingsMap);

    // MCU Full by Pillar
    const mcuPillars = [
      { label: 'Films MCU', stats: mcuMovies, gradient: 'from-red-600 to-amber-500' },
      { label: 'Séries Disney+ (Live-Action)', stats: computeSetStats(MCU_SERIES_SEASONS.filter((s) => s.franchise === 'Disney+'), activeViewingsMap), gradient: 'from-sky-500 to-indigo-500' },
      { label: 'Marvel Animation', stats: computeSetStats(MCU_SERIES_SEASONS.filter((s) => s.franchise === 'Marvel Animation'), activeViewingsMap), gradient: 'from-purple-500 to-fuchsia-500' },
      { label: 'Spéciaux MCU', stats: computeSetStats(MCU_SERIES_SEASONS.filter((s) => s.franchise === 'Spéciaux MCU'), activeViewingsMap), gradient: 'from-emerald-500 to-teal-500' },
      { label: 'Saga Defenders (Netflix)', stats: computeSetStats(MCU_SERIES_SEASONS.filter((s) => s.franchise === 'Defenders'), activeViewingsMap), gradient: 'from-rose-700 to-red-500' },
    ];

    // MCU Full by Phase (1..6 + Defenders)
    const mcuFullByPhase = [1, 2, 3, 4, 5, 6, 'Defenders'].map((p) => {
      const items = MCU_ALL_ITEMS.filter((m) => m.phase === p);
      const s = computeSetStats(items, activeViewingsMap);
      return {
        phase: p,
        label: p === 'Defenders' ? 'Saga Defenders' : `Phase ${p}`,
        seen: s.seenCount,
        total: s.totalCount,
        avg: s.itemAvg,
        pct: s.pct,
      };
    });

    // Multi-season series groupings
    const mcuSeriesGroups = computeSeriesGroups(MCU_SERIES_SEASONS, activeViewingsMap);
    const nonMcuSeriesGroups = computeSeriesGroups(NON_MCU_SERIES_SEASONS, activeViewingsMap);

    // Non-MCU Franchises Breakdown
    const nonMcuFranchiseNames = Array.from(new Set(NON_MCU_ALL_ITEMS.map((m) => m.franchise)));
    const nonMcuByFranchise = nonMcuFranchiseNames.map((franchise) => {
      const items = NON_MCU_ALL_ITEMS.filter((m) => m.franchise === franchise);
      const movieOnly = items.filter((i) => i.type === 'movie');
      const kind = movieOnly.length === items.length ? 'movies' : movieOnly.length === 0 ? 'series' : 'mixed';
      const s = computeSetStats(items, activeViewingsMap);
      return { franchise, kind, seen: s.seenCount, total: s.totalCount, avg: s.itemAvg, pct: s.pct };
    });

    // Insights & Fun (across ALL_TITLES)
    const allViewingsFlat = [];
    for (const item of ALL_TITLES) {
      const list = activeViewingsMap[item.id] || [];
      for (const v of list) {
        allViewingsFlat.push({ ...v, item });
      }
    }

    // Distribution histogram (buckets: 0-2, 2.5-4, 4.5-5.5, 6-6.5, 7-7.5, 8-8.5, 9-9.5, 10)
    const buckets = [
      { label: '0–2', min: 0, max: 2, count: 0, color: 'from-red-700 to-red-500' },
      { label: '2.5–4', min: 2.5, max: 4, count: 0, color: 'from-red-500 to-orange-500' },
      { label: '4.5–5.5', min: 4.5, max: 5.5, count: 0, color: 'from-orange-500 to-amber-500' },
      { label: '6–6.5', min: 6, max: 6.5, count: 0, color: 'from-amber-500 to-yellow-400' },
      { label: '7–7.5', min: 7, max: 7.5, count: 0, color: 'from-yellow-400 to-lime-400' },
      { label: '8–8.5', min: 8, max: 8.5, count: 0, color: 'from-emerald-500 to-teal-400' },
      { label: '9–9.5', min: 9, max: 9.5, count: 0, color: 'from-emerald-400 to-cyan-400' },
      { label: '10', min: 10, max: 10, count: 0, color: 'from-amber-300 to-yellow-200' },
    ];
    for (const v of allViewingsFlat) {
      const r = Number(v.rating || 0);
      const b = buckets.find((bk) => r >= bk.min && r <= bk.max);
      if (b) b.count++;
    }
    const maxBucket = Math.max(1, ...buckets.map((b) => b.count));

    // Median rating
    const sortedRatings = allViewingsFlat.map((v) => Number(v.rating || 0)).sort((a, b) => a - b);
    const median =
      sortedRatings.length === 0
        ? null
        : sortedRatings.length % 2 === 1
        ? sortedRatings[Math.floor(sortedRatings.length / 2)]
        : Math.round(((sortedRatings[sortedRatings.length / 2 - 1] + sortedRatings[sortedRatings.length / 2]) / 2) * 10) / 10;

    // By Context
    const ctxMap = {};
    for (const v of allViewingsFlat) {
      const c = v.context || 'Autre';
      if (!ctxMap[c]) ctxMap[c] = { context: c, count: 0, sum: 0 };
      ctxMap[c].count++;
      ctxMap[c].sum += Number(v.rating || 0);
    }
    const byContext = Object.values(ctxMap)
      .map((x) => ({
        ...x,
        avg: Math.round((x.sum / x.count) * 10) / 10,
        pct: Math.round((x.count / Math.max(1, allViewingsFlat.length)) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    // By Tag
    const tagMap = {};
    for (const v of allViewingsFlat) {
      for (const t of v.tags || []) {
        if (!tagMap[t]) tagMap[t] = { tag: t, count: 0, sum: 0 };
        tagMap[t].count++;
        tagMap[t].sum += Number(v.rating || 0);
      }
    }
    const byTag = Object.values(tagMap)
      .map((x) => ({ ...x, avg: Math.round((x.sum / x.count) * 10) / 10 }))
      .sort((a, b) => b.count - a.count);

    // Biggest opinion shifts on rewatches
    const shifts = [];
    for (const item of ALL_TITLES) {
      const list = activeViewingsMap[item.id] || [];
      if (list.length < 2) continue;
      const ordered = [...list].sort((a, b) => {
        if (a.date && b.date) return a.date.localeCompare(b.date);
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
      const first = Number(ordered[0].rating || 0);
      const last = Number(ordered[ordered.length - 1].rating || 0);
      const delta = Math.round((last - first) * 10) / 10;
      if (delta !== 0) {
        shifts.push({ item, first, last, delta, count: list.length });
      }
    }
    shifts.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

    // By Decade
    const decMap = {};
    for (const item of global.seenItems) {
      const dec = Math.floor(item.year / 10) * 10;
      if (!decMap[dec]) decMap[dec] = { decade: `${dec}s`, count: 0, sum: 0 };
      decMap[dec].count++;
      decMap[dec].sum += item.avg;
    }
    const byDecade = Object.values(decMap)
      .sort((a, b) => a.decade.localeCompare(b.decade))
      .map((x) => ({ ...x, avg: Math.round((x.sum / x.count) * 10) / 10 }));

    // Critical Spirit / Group Comparisons
    let groupInsights = null;
    if (activeGroupMembers.length > 1) {
      const targetUid = activeFriend ? activeFriend.uid : userId;
      const deltas = [];
      for (const item of global.seenItems) {
        const gAvgObj = groupAveragesByMovie[item.id];
        if (gAvgObj && gAvgObj.count > 1) {
          deltas.push(item.avg - gAvgObj.avg);
        }
      }
      const avgDelta =
        deltas.length > 0
          ? Math.round((deltas.reduce((a, b) => a + b, 0) / deltas.length) * 100) / 100
          : null;

      // Biggest disagreements in the group
      const disagreements = ALL_TITLES.map((item) => {
        const g = groupAveragesByMovie[item.id];
        if (!g || g.count < 2 || g.spread <= 0) return null;
        return { item, ...g };
      })
        .filter(Boolean)
        .sort((a, b) => b.spread - a.spread)
        .slice(0, 4);

      const leaderboard = activeGroupMembers.map((member) => {
        const s = computeSetStats(ALL_TITLES, member.viewingsByMovie || {});
        const mcuSeen = computeSetStats(MCU_MOVIES, member.viewingsByMovie || {}).seenCount;
        return {
          uid: member.uid,
          name: member.profileName || 'Anonyme',
          isCurrent: member.uid === targetUid,
          seenCount: s.seenCount,
          mcuSeen,
          totalViewings: s.totalViewings,
          avg: s.itemAvg,
        };
      });

      groupInsights = {
        avgDelta,
        comparedCount: deltas.length,
        disagreements,
        leaderboard: leaderboard.sort((a, b) => b.seenCount - a.seenCount),
        mostGenerous: [...leaderboard].filter((m) => m.avg !== null).sort((a, b) => b.avg - a.avg)[0] || null,
        harshest: [...leaderboard].filter((m) => m.avg !== null).sort((a, b) => a.avg - b.avg)[0] || null,
        topWatcher: [...leaderboard].sort((a, b) => b.totalViewings - a.totalViewings)[0] || null,
      };
    }

    return {
      mcuMovies,
      mcuSeries,
      mcuFull,
      nonMcuMovies,
      nonMcuSeries,
      nonMcuFull,
      global,
      mcuMoviesByPhase,
      infinitySaga,
      multiverseMoviesSaga,
      mcuPillars,
      mcuFullByPhase,
      mcuSeriesGroups,
      nonMcuSeriesGroups,
      nonMcuByFranchise,
      buckets,
      maxBucket,
      median,
      byContext,
      byTag,
      shifts: shifts.slice(0, 6),
      byDecade,
      groupInsights,
    };
  }, [activeViewingsMap, activeGroupMembers, groupAveragesByMovie, activeFriend, userId]);

  const selectedMovie = ALL_TITLES.find((m) => m.id === selectedMovieId) || null;

  const selectedSeries = useMemo(() => {
    if (!selectedSeriesId) return null;
    const seasons = allSeasonsBySeriesId[selectedSeriesId];
    if (!seasons || seasons.length === 0) return null;
    const first = seasons[0];
    const metrics = computeSeriesFolderMetrics(seasons);
    return {
      seriesId: selectedSeriesId,
      title: first.seriesTitle || first.title,
      franchise: first.franchise,
      category: first.category,
      universe: first.universe,
      gradient: first.gradient,
      coverItem: first,
      seasons,
      ...metrics,
    };
  }, [selectedSeriesId, allSeasonsBySeriesId, activeViewingsMap, groupAveragesByMovie]);

  // Seasons siblings for the Season Switcher inside modal
  const selectedSeriesSiblings = useMemo(() => {
    if (!selectedMovie || !selectedMovie.seriesId || selectedMovie.isSpecial) return [];
    const siblings = ALL_TITLES.filter(
      (m) => m.seriesId === selectedMovie.seriesId && !m.isSpecial
    ).sort((a, b) => (a.season || 0) - (b.season || 0));
    return siblings.length > 1 ? siblings : [];
  }, [selectedMovie]);

  useEffect(() => {
    setEditingViewingId(null);
    setConfirmingDeleteId(null);
    setNewRating(8);
    setNewDate(new Date().toISOString().slice(0, 10));
    setNewDateUnknown(false);
    setNewContext('Maison (Solo)');
    setNewNotes('');
    setNewTags([]);
  }, [selectedMovieId]);

  function getPosterForMovie(movie) {
    return movie.posterUrl || wikiPosters[movie.wiki] || wikiPosters[movie.id] || null;
  }

  function startEditViewing(v) {
    setEditingViewingId(v.id);
    setConfirmingDeleteId(null);
    setNewRating(Number(v.rating ?? 8));
    if (v.date) {
      setNewDate(v.date);
      setNewDateUnknown(false);
    } else {
      setNewDate(new Date().toISOString().slice(0, 10));
      setNewDateUnknown(true);
    }
    setNewContext(v.context || 'Maison (Solo)');
    setNewNotes(v.notes || '');
    setNewTags(v.tags || []);
  }

  function cancelEditViewing() {
    setEditingViewingId(null);
    setNewRating(8);
    setNewDate(new Date().toISOString().slice(0, 10));
    setNewDateUnknown(false);
    setNewContext('Maison (Solo)');
    setNewNotes('');
    setNewTags([]);
  }

  function handleAddViewing(e) {
    e.preventDefault();
    if (!selectedMovie) return;

    if (editingViewingId) {
      setViewingsByMovie((prev) => ({
        ...prev,
        [selectedMovie.id]: (prev[selectedMovie.id] || []).map((v) =>
          v.id === editingViewingId
            ? {
                ...v,
                rating: Number(newRating),
                date: newDateUnknown ? '' : newDate,
                context: newContext,
                notes: newNotes.trim(),
                tags: newTags,
              }
            : v
        ),
      }));
      cancelEditViewing();
      return;
    }

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      rating: Number(newRating),
      date: newDateUnknown ? '' : newDate,
      context: newContext,
      notes: newNotes.trim(),
      tags: newTags,
      createdAt: Date.now(),
    };
    setViewingsByMovie((prev) => ({
      ...prev,
      [selectedMovie.id]: [...(prev[selectedMovie.id] || []), entry],
    }));
    setNewNotes('');
    setNewTags([]);
    setNewDateUnknown(false);
  }

  function handleDeleteViewing(movieId, viewingId) {
    setViewingsByMovie((prev) => ({
      ...prev,
      [movieId]: (prev[movieId] || []).filter((v) => v.id !== viewingId),
    }));
    setConfirmingDeleteId(null);
    if (editingViewingId === viewingId) {
      cancelEditViewing();
    }
  }

  async function handleCreateGroup(e) {
    if (e) e.preventDefault();
    setGroupError('');
    if (!userId) {
      setShowAuthModal(true);
      return;
    }
    if (!isFirebaseConfigured || !db) {
      setGroupError('Configure Firebase pour activer les groupes en ligne.');
      return;
    }
    const cleanGroupName = newGroupName.trim() || 'Mon groupe MCU';
    const code = generateGroupCode();
    try {
      await setDoc(doc(db, 'groups', code), {
        code,
        name: cleanGroupName,
        createdBy: userId,
        createdAt: Date.now(),
        members: [userId],
      });
      setGroupCode(code);
      setNewGroupName('');
    } catch (err) {
      setGroupError('Impossible de créer le groupe : ' + err.message);
    }
  }

  async function handleKickMember(memberUid) {
    setGroupError('');
    if (!isGroupLeader || !groupCode || !db || memberUid === userId) return;
    try {
      await updateDoc(doc(db, 'groups', groupCode), {
        members: arrayRemove(memberUid),
      });
      setConfirmingKickId(null);
      if (viewingFriendId === memberUid) {
        setViewingFriendId(null);
      }
    } catch (err) {
      setGroupError('Impossible de retirer ce membre : ' + err.message);
    }
  }

  async function handleLeaveGroup() {
    if (groupCode && userId && db) {
      try {
        await updateDoc(doc(db, 'groups', groupCode), {
          members: arrayRemove(userId),
        });
      } catch {
        // ignore
      }
    }
    setGroupCode('');
    setGroupData(null);
    setViewingFriendId(null);
  }

  async function handleJoinGroup(e) {
    e.preventDefault();
    setGroupError('');
    if (!userId) {
      setShowAuthModal(true);
      return;
    }
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    if (!isFirebaseConfigured || !db) {
      setGroupError('Configure Firebase pour rejoindre un groupe.');
      return;
    }
    try {
      const groupRef = doc(db, 'groups', code);
      const snap = await getDoc(groupRef);
      if (!snap.exists()) {
        setGroupError('Aucun groupe trouvé avec ce code.');
        return;
      }
      await updateDoc(groupRef, { members: arrayUnion(userId) });
      setGroupCode(code);
      setJoinCodeInput('');
    } catch (err) {
      setGroupError('Erreur lors de la connexion au groupe : ' + err.message);
    }
  }

  function toggleTag(tag) {
    setNewTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  // Filter non-MCU franchises for selected sub-scope
  const visibleNonMcuFranchises = useMemo(() => {
    if (nonMcuStatsScope === 'movies') return stats.nonMcuByFranchise.filter((f) => f.kind !== 'series');
    if (nonMcuStatsScope === 'series') return stats.nonMcuByFranchise.filter((f) => f.kind !== 'movies');
    return stats.nonMcuByFranchise;
  }, [stats.nonMcuByFranchise, nonMcuStatsScope]);

  const activeNonMcuStats =
    nonMcuStatsScope === 'movies'
      ? stats.nonMcuMovies
      : nonMcuStatsScope === 'series'
      ? stats.nonMcuSeries
      : stats.nonMcuFull;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={marvelLogo}
              alt="Marvel Rated"
              className="w-10 h-10 rounded-xl object-cover shadow-lg shadow-red-900/40 ring-1 ring-white/10 shrink-0"
            />
            <div>
              <h1 className="text-lg font-black tracking-tight flex items-center gap-2">
                MARVEL<span className="text-red-500">RATED</span>
              </h1>
              <p className="text-[11px] text-zinc-400">
                {stats.mcuMovies.seenCount}/{MCU_MOVIES.length} films MCU · {stats.global.seenCount}/{ALL_TITLES.length} titres · {stats.global.totalViewings} visionnements
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {authUser ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border bg-emerald-950/50 border-emerald-800/60 text-emerald-300">
                  <Cloud className="w-3.5 h-3.5" />
                  <span className="font-semibold max-w-[120px] truncate">{profileName}</span>
                </span>
                <button
                  onClick={handleLogout}
                  title="Se déconnecter"
                  className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthSuccess('');
                  setShowAuthModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-semibold transition"
              >
                <LogIn className="w-4 h-4 text-red-400" />
                <span>Connexion</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto pb-2">
          {[
            { id: 'catalogue', label: 'Catalogue', icon: Film },
            { id: 'classement', label: 'Classement Top', icon: Trophy },
            { id: 'journal', label: 'Journal', icon: BookOpen },
            { id: 'stats', label: 'Statistiques', icon: BarChart3 },
            { id: 'amis', label: 'Amis & Groupe', icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-red-600/15 text-red-400 border border-red-600/40'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Warning banner when not logged in */}
      {!authUser && (
        <div className="bg-amber-950/80 border-b border-amber-700/60 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Attention :</strong> Tu n'es pas connecté et tu pourrais perdre tes notes. Connecte-toi en haut à droite pour sauvegarder dans le cloud.
              </span>
            </div>
            <button
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setAuthSuccess('');
                setShowAuthModal(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold transition shrink-0"
            >
              Se connecter
            </button>
          </div>
        </div>
      )}

      {/* Banner when viewing a friend's profile */}
      {activeFriend && (
        <div className="bg-indigo-950/70 border-b border-indigo-800/60 px-4 py-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between text-xs">
            <span className="text-indigo-200">
              Tu consultes actuellement le profil de <strong>{activeFriend.profileName}</strong> (lecture seule).
            </span>
            <button
              onClick={() => setViewingFriendId(null)}
              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
            >
              Revenir à mon profil
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        {/* TAB 1: CATALOGUE */}
        {activeTab === 'catalogue' && (
          <div className="space-y-4">
            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'mcu-movie', label: 'Films MCU', count: categoryCardCounts['mcu-movie'], title: `${MCU_MOVIES.length} films MCU`, icon: Film },
                { id: 'mcu-series', label: 'Séries MCU', count: categoryCardCounts['mcu-series'], title: `${categoryCardCounts['mcu-series']} séries/spéciaux (${MCU_SERIES_SEASONS.length} saisons/spéciaux)`, icon: Tv },
                { id: 'non-mcu-movie', label: 'Films Hors-MCU', count: categoryCardCounts['non-mcu-movie'], title: `${NON_MCU_MOVIES.length} films Hors-MCU`, icon: Film },
                { id: 'non-mcu-series', label: 'Séries Hors-MCU', count: categoryCardCounts['non-mcu-series'], title: `${categoryCardCounts['non-mcu-series']} séries (${NON_MCU_SERIES_SEASONS.length} saisons)`, icon: Tv },
                { id: 'all', label: 'Tout', count: categoryCardCounts['all'], title: `${categoryCardCounts['all']} cartes (${ALL_TITLES.length} films/saisons)`, icon: Layers },
              ].map((cat) => {
                const Icon = cat.icon;
                const active = catalogCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    title={cat.title}
                    onClick={() => setCatalogCategory(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                      active
                        ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                        : 'bg-zinc-900/70 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {cat.label}
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${active ? 'bg-zinc-950/15 text-zinc-900' : 'bg-zinc-800 text-zinc-400'}`}>
                      {cat.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Filter Toolbar */}
            <div className="flex flex-wrap items-center gap-3 bg-zinc-900/70 border border-zinc-800/80 p-3 rounded-xl">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un titre, une franchise ou une année..."
                  className="w-full pl-9 pr-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm focus:outline-none focus:border-red-500"
                />
              </div>

              <select
                value={subFilter}
                onChange={(e) => setSubFilter(e.target.value)}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-medium focus:outline-none focus:border-red-500"
              >
                {subFilterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-medium focus:outline-none focus:border-red-500"
              >
                <option value="all">Tous les statuts</option>
                <option value="seen">Vus</option>
                <option value="unseen">Pas encore vus</option>
                <option value="rewatched">Revus (2+ fois)</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-medium focus:outline-none focus:border-red-500"
              >
                <option value="release">Ordre du catalogue</option>
                <option value="rating-desc">Meilleure moyenne</option>
                <option value="views-desc">Plus revus</option>
                <option value="year-desc">Plus récents</option>
                <option value="year-asc">Plus anciens</option>
              </select>
            </div>

            {catalogCards.length === 0 ? (
              <div className="text-center py-14 bg-zinc-900/50 border border-zinc-800 rounded-2xl">
                <Search className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                <p className="text-sm text-zinc-300 font-semibold">Aucun titre ne correspond à ces filtres.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 pt-1">
                {catalogCards.map((card) => {
                  const poster = getPosterForMovie(card.coverItem);
                  const isSeries = card.type !== 'movie';
                  const shortFr = SHORT_FRANCHISE[card.franchise] || card.franchise;

                  if (card.isSeriesFolder) {
                    return (
                      <div
                        key={card.key}
                        onClick={() => {
                          setSelectedMovieId(null);
                          setSelectedSeriesId(card.seriesId);
                        }}
                        className="group relative cursor-pointer transition-transform hover:-translate-y-0.5 flex flex-col"
                      >
                        {/* Subtle stacked folder layers peeking above */}
                        <div className="pointer-events-none absolute -top-2 left-3.5 right-3.5 h-3 rounded-t-lg bg-zinc-800/55 border border-b-0 border-zinc-700/50 transition-transform group-hover:-translate-y-0.5" />
                        <div className="pointer-events-none absolute -top-1 left-2 right-2 h-2.5 rounded-t-lg bg-zinc-800/85 border border-b-0 border-zinc-700/70 transition-transform group-hover:-translate-y-0.5" />

                        <div className="relative flex-1 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-700/90 group-hover:border-red-500/70 transition-colors flex flex-col shadow-lg group-hover:shadow-red-950/30">
                          <div className={`relative aspect-[2/3] bg-gradient-to-br ${card.gradient} overflow-hidden`}>
                            {poster ? (
                              <img
                                src={poster}
                                alt={card.title}
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                                <Folder className="w-8 h-8 text-white/35 mb-2" />
                                <span className="text-xs font-bold text-white/80 line-clamp-3">
                                  {card.title}
                                </span>
                              </div>
                            )}

                            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-zinc-950 via-zinc-950/60 to-transparent" />

                            <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-1">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/85 backdrop-blur text-sky-200 border border-sky-500/35">
                                <Folder className="w-2.5 h-2.5 text-sky-400" />
                                {card.totalCount} saisons
                              </span>
                              {card.seenCount > 0 && (
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md backdrop-blur border ${
                                    card.isComplete
                                      ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/45'
                                      : 'bg-zinc-950/85 text-zinc-200 border-zinc-700/60'
                                  }`}
                                >
                                  <Eye className="w-3 h-3" />
                                  {card.seenCount}/{card.totalCount}
                                </span>
                              )}
                            </div>

                            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                              {card.avg !== null ? (
                                <RatingBadge value={card.avg} size="sm" />
                              ) : (
                                <span className="text-[10px] text-zinc-300 bg-zinc-950/80 border border-zinc-700/60 px-2 py-0.5 rounded-full">
                                  Ouvrir · {card.totalCount} S
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                            <h3 className="text-xs font-bold text-zinc-100 line-clamp-2 leading-snug">
                              {card.title}
                            </h3>
                            <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
                              <span className="truncate">{card.yearLabel} · {shortFr}</span>
                              {card.groupAvg !== null && activeGroupMembers.length > 1 && (
                                <span className="text-indigo-300 flex items-center gap-1 shrink-0">
                                  <Users className="w-3 h-3" /> {formatRating(card.groupAvg)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const movie = card.movie;
                  return (
                    <div
                      key={card.key}
                      onClick={() => {
                        setSelectedSeriesId(null);
                        setSelectedMovieId(movie.id);
                      }}
                      className="group relative rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800/80 hover:border-red-500/60 transition-all cursor-pointer flex flex-col shadow-lg hover:shadow-red-950/30 hover:-translate-y-0.5"
                    >
                      <div className={`relative aspect-[2/3] bg-gradient-to-br ${movie.gradient} overflow-hidden`}>
                        {poster ? (
                          <img
                            src={poster}
                            alt={card.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                            {isSeries ? (
                              <Tv className="w-8 h-8 text-white/30 mb-2" />
                            ) : (
                              <Film className="w-8 h-8 text-white/30 mb-2" />
                            )}
                            <span className="text-xs font-bold text-white/80 line-clamp-3">
                              {card.title}
                            </span>
                          </div>
                        )}

                        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-zinc-950 via-zinc-950/60 to-transparent" />

                        <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-1">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/85 backdrop-blur text-zinc-200 border border-zinc-700/60">
                            {isSeries && <Tv className="w-2.5 h-2.5 text-sky-400" />}
                            {getItemBadgeLabel(movie)}
                          </span>
                          {card.totalViewings > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/85 backdrop-blur text-zinc-200 border border-zinc-700/60">
                              <Eye className="w-3 h-3 text-red-400" />
                              {card.totalViewings}x
                            </span>
                          )}
                        </div>

                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                          {card.avg !== null ? (
                            <RatingBadge value={card.avg} size="sm" />
                          ) : (
                            <span className="text-[10px] text-zinc-400 bg-zinc-950/75 px-2 py-0.5 rounded-full">
                              Non vu
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                        <h3 className="text-xs font-bold text-zinc-100 line-clamp-2 leading-snug">
                          {card.title}
                        </h3>
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>{card.yearLabel}</span>
                          {card.groupAvg !== null && activeGroupMembers.length > 1 && (
                            <span className="text-indigo-300 flex items-center gap-1">
                              <Users className="w-3 h-3" /> {formatRating(card.groupAvg)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CLASSEMENT TOP */}
        {activeTab === 'classement' && (
          <div className="space-y-5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'mcu-movie', label: 'Films MCU' },
                { id: 'mcu-series', label: 'Séries MCU' },
                { id: 'mcu-full', label: 'MCU complète' },
                { id: 'non-mcu-movie', label: 'Films Hors-MCU' },
                { id: 'non-mcu-series', label: 'Séries Hors-MCU' },
                { id: 'all', label: 'Tout confondu' },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setRankingScope(s.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                    rankingScope === s.id
                      ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                      : 'bg-zinc-900/70 text-zinc-300 border-zinc-800 hover:bg-zinc-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {rankedMovies.length === 0 ? (
              <div className="text-center py-16 bg-zinc-900/50 border border-zinc-800 rounded-2xl">
                <Trophy className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                <p className="text-zinc-300 font-semibold">Aucun titre noté dans cette catégorie</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Clique sur un titre dans le catalogue pour enregistrer ton premier visionnement.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {rankedMovies.slice(0, 3).map((movie, idx) => {
                    const poster = getPosterForMovie(movie);
                    const medalColors = [
                      'from-amber-500/20 to-zinc-900 border-amber-500/50',
                      'from-zinc-400/20 to-zinc-900 border-zinc-400/40',
                      'from-orange-700/20 to-zinc-900 border-orange-600/40',
                    ];
                    return (
                      <div
                        key={movie.id}
                        onClick={() => setSelectedMovieId(movie.id)}
                        className={`cursor-pointer rounded-2xl p-4 bg-gradient-to-br ${medalColors[idx]} border flex items-center gap-4 hover:scale-[1.01] transition`}
                      >
                        <div className="text-3xl font-black text-white/80 w-10 text-center">
                          #{idx + 1}
                        </div>
                        <div className="w-14 h-20 rounded-lg overflow-hidden bg-zinc-800 shrink-0">
                          {poster && (
                            <img src={poster} alt={movie.title} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-sm truncate">{movie.title}</h3>
                          <p className="text-xs text-zinc-400 mb-2">
                            {movie.year} · {movie.viewings.length} visionnement
                            {movie.viewings.length > 1 ? 's' : ''}
                          </p>
                          <RatingBadge value={movie.avg} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl divide-y divide-zinc-800/80 overflow-hidden">
                  {rankedMovies.map((movie, idx) => {
                    const poster = getPosterForMovie(movie);
                    const groupAvg = groupAveragesByMovie[movie.id];
                    return (
                      <div
                        key={movie.id}
                        onClick={() => setSelectedMovieId(movie.id)}
                        className="flex items-center gap-4 p-3 hover:bg-zinc-800/50 cursor-pointer transition"
                      >
                        <span className="w-8 text-center font-black text-sm text-zinc-400">
                          #{idx + 1}
                        </span>
                        <div className="w-10 h-14 rounded overflow-hidden bg-zinc-800 shrink-0">
                          {poster && (
                            <img src={poster} alt={movie.title} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-bold truncate">{movie.title}</h4>
                          <p className="text-xs text-zinc-400">
                            {movie.year} · {getItemShortCategory(movie)} · {movie.viewings.length}x vu
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {groupAvg && activeGroupMembers.length > 1 && (
                            <span className="hidden sm:inline-flex items-center gap-1 text-xs text-indigo-300 bg-indigo-950/60 px-2 py-1 rounded-full border border-indigo-800/50">
                              <Users className="w-3 h-3" /> {formatRating(groupAvg.avg)}/10
                            </span>
                          )}
                          <RatingBadge value={movie.avg} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: JOURNAL */}
        {activeTab === 'journal' && (
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'all', label: 'Tout' },
                { id: 'mcu-movie', label: 'Films MCU' },
                { id: 'mcu-series', label: 'Séries MCU' },
                { id: 'non-mcu-all', label: 'Hors-MCU' },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setJournalScope(s.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                    journalScope === s.id
                      ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                      : 'bg-zinc-900/70 text-zinc-300 border-zinc-800 hover:bg-zinc-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {journalEntries.length === 0 ? (
              <div className="text-center py-16 bg-zinc-900/50 border border-zinc-800 rounded-2xl">
                <BookOpen className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                <p className="text-zinc-300 font-semibold">Ton journal de visionnements est vide ici</p>
              </div>
            ) : (
              <div className="space-y-3">
                {journalEntries.map((entry) => {
                  const poster = getPosterForMovie(entry.movie);
                  return (
                    <div
                      key={entry.id}
                      onClick={() => setSelectedMovieId(entry.movie.id)}
                      className="bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 flex gap-4 cursor-pointer transition"
                    >
                      <div className="w-12 h-18 rounded-lg overflow-hidden bg-zinc-800 shrink-0">
                        {poster && (
                          <img src={poster} alt={entry.movie.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-bold text-sm">{entry.movie.title}</h4>
                              <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 font-semibold">
                                {getItemShortCategory(entry.movie)}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-400">
                              {entry.date || 'Date inconnue'} · {entry.context} · Visionnement #{entry.watchNumber}
                            </p>
                          </div>
                          <RatingBadge value={entry.rating} />
                        </div>
                        {entry.tags?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {entry.tags.map((t) => (
                              <span
                                key={t}
                                className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                        {entry.notes && (
                          <p className="text-xs text-zinc-300 leading-relaxed">{entry.notes}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: STATISTIQUES COMPLÈTES */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            {/* Sub-tab selector */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'mcu-movies', label: 'Films MCU', icon: Film },
                { id: 'mcu-full', label: 'MCU complète', icon: Layers },
                { id: 'non-mcu', label: 'Hors-MCU', icon: Tv },
                { id: 'insights', label: 'Insights & Fun', icon: Sparkles },
              ].map((st) => {
                const Icon = st.icon;
                const active = statsView === st.id;
                return (
                  <button
                    key={st.id}
                    onClick={() => setStatsView(st.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap border transition ${
                      active
                        ? 'bg-red-600/15 text-red-400 border-red-600/40'
                        : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {st.label}
                  </button>
                );
              })}
            </div>

            {/* SUB-VIEW 1: FILMS MCU (la base classique enrichie) */}
            {statsView === 'mcu-movies' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatKpiCard
                    label="Films MCU vus"
                    value={stats.mcuMovies.seenCount}
                    sub={`/ ${stats.mcuMovies.totalCount}`}
                  />
                  <StatKpiCard
                    label="Total visionnements"
                    value={stats.mcuMovies.totalViewings}
                  />
                  <StatKpiCard
                    label="Moyenne globale"
                    value={stats.mcuMovies.avg !== null ? `${formatRating(stats.mcuMovies.avg)}/10` : '—'}
                    accent="text-amber-400"
                  />
                  <StatKpiCard
                    label="Progression MCU"
                    value={`${stats.mcuMovies.pct}%`}
                    accent="text-red-400"
                  />
                </div>

                {/* Duel Saga de l'Infini vs Multivers */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { title: "Saga de l'Infini (Phases 1–3)", s: stats.infinitySaga, color: 'from-amber-600/20 to-zinc-900 border-amber-500/30', bar: 'from-amber-500 to-red-500' },
                    { title: 'Saga du Multivers (Phases 4–6)', s: stats.multiverseMoviesSaga, color: 'from-purple-600/20 to-zinc-900 border-purple-500/30', bar: 'from-purple-500 to-sky-500' },
                  ].map((saga) => (
                    <div key={saga.title} className={`rounded-2xl p-5 bg-gradient-to-br ${saga.color} border space-y-3`}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-sm">{saga.title}</h3>
                        <RatingBadge value={saga.s.itemAvg} size="sm" />
                      </div>
                      <ProgressBarRow
                        label={`${saga.s.seenCount}/${saga.s.totalCount} films vus`}
                        valueText={`${saga.s.pct}%`}
                        pct={saga.s.pct}
                        gradient={saga.bar}
                      />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm">Moyenne par Phase MCU</h3>
                    <div className="space-y-3">
                      {stats.mcuMoviesByPhase.map((p) => (
                        <ProgressBarRow
                          key={p.phase}
                          label={p.label}
                          meta={`(${p.seen}/${p.total} vus)`}
                          valueText={p.avg !== null ? `${formatRating(p.avg)}/10` : '—'}
                          pct={p.avg !== null ? (p.avg / 10) * 100 : 0}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm">Films MCU les plus revus</h3>
                    {stats.mcuMovies.mostRewatched.length === 0 ? (
                      <p className="text-xs text-zinc-500">Aucun visionnement enregistré.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {stats.mcuMovies.mostRewatched.map((m) => (
                          <div
                            key={m.id}
                            onClick={() => setSelectedMovieId(m.id)}
                            className="flex items-center justify-between text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-zinc-700"
                          >
                            <span className="font-semibold truncate">{m.title}</span>
                            <span className="px-2 py-0.5 rounded-full bg-red-600/20 text-red-400 font-bold shrink-0">
                              {m.viewings.length}x
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Top 3 & Flop 3 Films MCU */}
                {stats.mcuMovies.top3.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-3">
                      <h3 className="font-bold text-sm text-emerald-400">Tes 3 meilleurs films MCU</h3>
                      {stats.mcuMovies.top3.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => setSelectedMovieId(m.id)}
                          className="flex items-center justify-between gap-2 text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-emerald-700/60"
                        >
                          <span className="font-semibold truncate">{m.title}</span>
                          <RatingBadge value={m.avg} size="sm" />
                        </div>
                      ))}
                    </div>
                    {stats.mcuMovies.bottom3.length > 0 && (
                      <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-3">
                        <h3 className="font-bold text-sm text-red-400">Tes 3 films MCU les moins aimés</h3>
                        {stats.mcuMovies.bottom3.map((m) => (
                          <div
                            key={m.id}
                            onClick={() => setSelectedMovieId(m.id)}
                            className="flex items-center justify-between gap-2 text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-red-700/60"
                          >
                            <span className="font-semibold truncate">{m.title}</span>
                            <RatingBadge value={m.avg} size="sm" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SUB-VIEW 2: MCU COMPLÈTE (Films + Séries Disney+/Anim/Spéciaux + Defenders) */}
            {statsView === 'mcu-full' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatKpiCard
                    label="Titres MCU vus"
                    value={stats.mcuFull.seenCount}
                    sub={`/ ${stats.mcuFull.totalCount}`}
                  />
                  <StatKpiCard
                    label="Total visionnements"
                    value={stats.mcuFull.totalViewings}
                  />
                  <StatKpiCard
                    label="Moyenne MCU complète"
                    value={stats.mcuFull.avg !== null ? `${formatRating(stats.mcuFull.avg)}/10` : '—'}
                    accent="text-amber-400"
                  />
                  <StatKpiCard
                    label="Complétion globale"
                    value={`${stats.mcuFull.pct}%`}
                    accent="text-sky-400"
                  />
                </div>

                {/* Pillars breakdown */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm">Répartition par pilier MCU</h3>
                    <div className="space-y-3.5">
                      {stats.mcuPillars.map((pil) => (
                        <ProgressBarRow
                          key={pil.label}
                          label={pil.label}
                          meta={`(${pil.stats.seenCount}/${pil.stats.totalCount})`}
                          valueText={pil.stats.itemAvg !== null ? `${formatRating(pil.stats.itemAvg)}/10` : `${pil.stats.pct}%`}
                          pct={pil.stats.pct}
                          gradient={pil.gradient}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm">Moyenne par Phase (Films + Séries)</h3>
                    <div className="space-y-3">
                      {stats.mcuFullByPhase.map((p) => (
                        <ProgressBarRow
                          key={String(p.phase)}
                          label={p.label}
                          meta={`(${p.seen}/${p.total} vus)`}
                          valueText={p.avg !== null ? `${formatRating(p.avg)}/10` : '—'}
                          pct={p.avg !== null ? (p.avg / 10) * 100 : 0}
                          gradient={p.phase === 'Defenders' ? 'from-rose-700 to-red-500' : 'from-red-600 to-amber-500'}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Multi-season MCU Series breakdown */}
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm">Séries MCU multi-saisons (bilan par série)</h3>
                    <span className="text-[11px] text-zinc-500">Clique sur une saison pour l'ouvrir</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {stats.mcuSeriesGroups.map((ser) => (
                      <div key={ser.seriesId} className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{ser.seriesTitle}</p>
                            <p className="text-[10px] text-zinc-500">
                              {ser.franchise} · {ser.seenCount}/{ser.totalCount} saisons vues
                            </p>
                          </div>
                          <RatingBadge value={ser.avg} size="sm" />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {ser.seasons.map((sn) => (
                            <button
                              key={sn.id}
                              onClick={() => setSelectedMovieId(sn.id)}
                              className={`text-[10px] px-2 py-1 rounded-md border font-semibold transition ${
                                sn.avg !== null
                                  ? 'bg-zinc-800 border-zinc-700 text-zinc-100 hover:border-red-500'
                                  : 'bg-zinc-950 border-zinc-800/80 text-zinc-500 hover:text-zinc-300'
                              }`}
                            >
                              S{sn.season} {sn.avg !== null ? `· ${formatRating(sn.avg)}` : ''}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-VIEW 3: HORS-MCU (Films & Séries Legacy) */}
            {statsView === 'non-mcu' && (
              <div className="space-y-6">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {[
                    { id: 'all', label: `Tout Hors-MCU (${NON_MCU_ALL_ITEMS.length})` },
                    { id: 'movies', label: `Films Hors-MCU (${NON_MCU_MOVIES.length})` },
                    { id: 'series', label: `Séries Hors-MCU (${NON_MCU_SERIES_SEASONS.length})` },
                  ].map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setNonMcuStatsScope(s.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                        nonMcuStatsScope === s.id
                          ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                          : 'bg-zinc-900/70 text-zinc-300 border-zinc-800 hover:bg-zinc-800'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatKpiCard
                    label="Titres vus"
                    value={activeNonMcuStats.seenCount}
                    sub={`/ ${activeNonMcuStats.totalCount}`}
                  />
                  <StatKpiCard
                    label="Total visionnements"
                    value={activeNonMcuStats.totalViewings}
                  />
                  <StatKpiCard
                    label="Moyenne Hors-MCU"
                    value={activeNonMcuStats.avg !== null ? `${formatRating(activeNonMcuStats.avg)}/10` : '—'}
                    accent="text-amber-400"
                  />
                  <StatKpiCard
                    label="Progression"
                    value={`${activeNonMcuStats.pct}%`}
                    accent="text-indigo-400"
                  />
                </div>

                {/* Quick Duel MCU vs Hors-MCU */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-gradient-to-br from-red-900/20 to-zinc-900 border border-red-800/40 rounded-2xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-zinc-400">Moyenne MCU (complet)</p>
                      <p className="text-lg font-black text-zinc-100">{stats.mcuFull.seenCount} titres vus</p>
                    </div>
                    <RatingBadge value={stats.mcuFull.itemAvg} size="lg" />
                  </div>
                  <div className="bg-gradient-to-br from-indigo-900/20 to-zinc-900 border border-indigo-800/40 rounded-2xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-zinc-400">Moyenne Hors-MCU (complet)</p>
                      <p className="text-lg font-black text-zinc-100">{stats.nonMcuFull.seenCount} titres vus</p>
                    </div>
                    <RatingBadge value={stats.nonMcuFull.itemAvg} size="lg" />
                  </div>
                </div>

                {/* Franchises Progress & Averages */}
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                  <h3 className="font-bold text-sm">Progression & moyenne par franchise</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {visibleNonMcuFranchises.map((f) => (
                      <ProgressBarRow
                        key={f.franchise}
                        label={f.franchise}
                        meta={`(${f.seen}/${f.total} vus)`}
                        valueText={f.avg !== null ? `${formatRating(f.avg)}/10` : `${f.pct}%`}
                        pct={f.pct}
                        gradient={f.kind === 'series' ? 'from-sky-500 to-indigo-500' : 'from-amber-500 to-indigo-500'}
                      />
                    ))}
                  </div>
                </div>

                {/* Multi-season Non-MCU Series */}
                {nonMcuStatsScope !== 'movies' && (
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm">Séries Hors-MCU multi-saisons</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {stats.nonMcuSeriesGroups.map((ser) => (
                        <div key={ser.seriesId} className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">{ser.seriesTitle}</p>
                              <p className="text-[10px] text-zinc-500">
                                {ser.franchise} · {ser.seenCount}/{ser.totalCount} saisons vues
                              </p>
                            </div>
                            <RatingBadge value={ser.avg} size="sm" />
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {ser.seasons.map((sn) => (
                              <button
                                key={sn.id}
                                onClick={() => setSelectedMovieId(sn.id)}
                                className={`text-[10px] px-2 py-1 rounded-md border font-semibold transition ${
                                  sn.avg !== null
                                    ? 'bg-zinc-800 border-zinc-700 text-zinc-100 hover:border-indigo-400'
                                    : 'bg-zinc-950 border-zinc-800/80 text-zinc-500 hover:text-zinc-300'
                                }`}
                              >
                                S{sn.season} {sn.avg !== null ? `· ${formatRating(sn.avg)}` : ''}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeNonMcuStats.top3.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-3">
                      <h3 className="font-bold text-sm text-emerald-400">Tes 3 favoris Hors-MCU</h3>
                      {activeNonMcuStats.top3.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => setSelectedMovieId(m.id)}
                          className="flex items-center justify-between gap-2 text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-emerald-700/60"
                        >
                          <span className="font-semibold truncate">{m.title}</span>
                          <RatingBadge value={m.avg} size="sm" />
                        </div>
                      ))}
                    </div>
                    {activeNonMcuStats.bottom3.length > 0 && (
                      <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-3">
                        <h3 className="font-bold text-sm text-red-400">Tes 3 moins aimés Hors-MCU</h3>
                        {activeNonMcuStats.bottom3.map((m) => (
                          <div
                            key={m.id}
                            onClick={() => setSelectedMovieId(m.id)}
                            className="flex items-center justify-between gap-2 text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-red-700/60"
                          >
                            <span className="font-semibold truncate">{m.title}</span>
                            <RatingBadge value={m.avg} size="sm" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SUB-VIEW 4: INSIGHTS & FUN (Global across all 146 titles) */}
            {statsView === 'insights' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatKpiCard label="Tous titres vus" value={stats.global.seenCount} sub={`/ ${ALL_TITLES.length}`} />
                  <StatKpiCard label="Visionnements totaux" value={stats.global.totalViewings} />
                  <StatKpiCard
                    label="Note médiane"
                    value={stats.median !== null ? `${formatRating(stats.median)}/10` : '—'}
                    accent="text-amber-400"
                  />
                  <StatKpiCard
                    label="Esprit critique"
                    value={
                      stats.groupInsights?.avgDelta !== null && stats.groupInsights?.avgDelta !== undefined
                        ? `${stats.groupInsights.avgDelta > 0 ? '+' : ''}${stats.groupInsights.avgDelta}`
                        : '—'
                    }
                    sub={
                      stats.groupInsights?.avgDelta !== null && stats.groupInsights?.avgDelta !== undefined
                        ? 'vs groupe'
                        : ''
                    }
                    accent={
                      stats.groupInsights?.avgDelta > 0
                        ? 'text-emerald-400'
                        : stats.groupInsights?.avgDelta < 0
                        ? 'text-rose-400'
                        : 'text-zinc-300'
                    }
                  />
                </div>

                {/* Histogram of Ratings */}
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm">Distribution de tes notes</h3>
                    <span className="text-[11px] text-zinc-500">Sur l'ensemble de tes visionnements</span>
                  </div>
                  {stats.global.totalViewings === 0 ? (
                    <p className="text-xs text-zinc-500">Enregistre quelques notes pour voir ta courbe.</p>
                  ) : (
                    <div className="grid grid-cols-8 gap-2 items-end h-40 pt-4">
                      {stats.buckets.map((bk) => {
                        const heightPct = Math.round((bk.count / stats.maxBucket) * 100);
                        return (
                          <div key={bk.label} className="flex flex-col items-center gap-1.5 h-full justify-end">
                            <span className="text-[10px] font-bold text-zinc-300">{bk.count > 0 ? bk.count : ''}</span>
                            <div className="w-full max-w-[36px] bg-zinc-800/60 rounded-t-md h-24 flex items-end overflow-hidden">
                              <div
                                className={`w-full bg-gradient-to-t ${bk.color} rounded-t-md transition-all duration-500`}
                                style={{ height: `${bk.count > 0 ? Math.max(8, heightPct) : 0}%` }}
                              />
                            </div>
                            <span className="text-[10px] text-zinc-400 font-semibold whitespace-nowrap">{bk.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Contexts & Decades */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm">Répartition par contexte</h3>
                    {stats.byContext.length === 0 ? (
                      <p className="text-xs text-zinc-500">Aucun visionnement enregistré.</p>
                    ) : (
                      <div className="space-y-3">
                        {stats.byContext.map((c) => (
                          <ProgressBarRow
                            key={c.context}
                            label={c.context}
                            meta={`(${c.count}x · ${c.pct}%)`}
                            valueText={`moy. ${formatRating(c.avg)}/10`}
                            pct={c.pct}
                            gradient="from-sky-500 to-emerald-400"
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm">Moyenne par décennie</h3>
                    {stats.byDecade.length === 0 ? (
                      <p className="text-xs text-zinc-500">Aucun titre noté.</p>
                    ) : (
                      <div className="space-y-3">
                        {stats.byDecade.map((d) => (
                          <ProgressBarRow
                            key={d.decade}
                            label={`Années ${d.decade}`}
                            meta={`(${d.count} titres)`}
                            valueText={`${formatRating(d.avg)}/10`}
                            pct={(d.avg / 10) * 100}
                            gradient="from-amber-500 to-red-500"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Favorite Tags & Rewatch Shifts */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Tag className="w-4 h-4 text-red-400" /> Tes tags les plus utilisés
                    </h3>
                    {stats.byTag.length === 0 ? (
                      <p className="text-xs text-zinc-500">Aucun tag ajouté à tes reviews pour le moment.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {stats.byTag.map((t) => (
                          <div
                            key={t.tag}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950/80 border border-zinc-800 text-xs"
                          >
                            <span className="font-semibold text-zinc-200">{t.tag}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-600/20 text-red-300 font-bold">
                              {t.count}x
                            </span>
                            <span className="text-[10px] text-amber-300 font-semibold">
                              {formatRating(t.avg)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-amber-400" /> Plus gros changements d'avis
                    </h3>
                    {stats.shifts.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        Revois un film ou une saison avec une note différente pour voir ton évolution ici.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {stats.shifts.map((sh) => (
                          <div
                            key={sh.item.id}
                            onClick={() => setSelectedMovieId(sh.item.id)}
                            className="flex items-center justify-between gap-2 text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-zinc-700"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold truncate">{sh.item.title}</p>
                              <p className="text-[10px] text-zinc-500">
                                {formatRating(sh.first)} → {formatRating(sh.last)} ({sh.count} visionnements)
                              </p>
                            </div>
                            <span
                              className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                                sh.delta > 0
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-red-500/20 text-red-300'
                              }`}
                            >
                              {sh.delta > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                              {sh.delta > 0 ? '+' : ''}
                              {formatRating(sh.delta)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Group Duel & Disagreements */}
                {stats.groupInsights && (
                  <div className="bg-zinc-900/70 border border-indigo-900/60 rounded-2xl p-5 space-y-5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h3 className="font-bold text-sm flex items-center gap-2 text-indigo-200">
                        <Scale className="w-4 h-4 text-indigo-400" /> Duel & Esprit critique du groupe ({activeGroupMembers.length} membres)
                      </h3>
                      {stats.groupInsights.comparedCount > 0 && (
                        <span className="text-[11px] text-zinc-400">
                          Basé sur {stats.groupInsights.comparedCount} titres vus en commun
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {stats.groupInsights.mostGenerous && (
                        <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3">
                          <p className="text-[10px] text-emerald-400 font-bold uppercase">Plus généreux</p>
                          <p className="text-sm font-black mt-0.5 truncate">{stats.groupInsights.mostGenerous.name}</p>
                          <p className="text-xs text-zinc-400">moy. {formatRating(stats.groupInsights.mostGenerous.avg)}/10</p>
                        </div>
                      )}
                      {stats.groupInsights.harshest && (
                        <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3">
                          <p className="text-[10px] text-rose-400 font-bold uppercase">Plus sévère</p>
                          <p className="text-sm font-black mt-0.5 truncate">{stats.groupInsights.harshest.name}</p>
                          <p className="text-xs text-zinc-400">moy. {formatRating(stats.groupInsights.harshest.avg)}/10</p>
                        </div>
                      )}
                      {stats.groupInsights.topWatcher && (
                        <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3">
                          <p className="text-[10px] text-amber-400 font-bold uppercase">Plus gros fan</p>
                          <p className="text-sm font-black mt-0.5 truncate">{stats.groupInsights.topWatcher.name}</p>
                          <p className="text-xs text-zinc-400">{stats.groupInsights.topWatcher.totalViewings} visionnements</p>
                        </div>
                      )}
                    </div>

                    {stats.groupInsights.disagreements.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-zinc-300">Plus gros désaccords du groupe</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {stats.groupInsights.disagreements.map((d) => (
                            <div
                              key={d.item.id}
                              onClick={() => setSelectedMovieId(d.item.id)}
                              className="flex items-center justify-between gap-2 text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-indigo-500/60"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold truncate">{d.item.title}</p>
                                <p className="text-[10px] text-zinc-500">
                                  Min {formatRating(d.min)} · Max {formatRating(d.max)} · Moy {formatRating(d.avg)}
                                </p>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-bold text-[10px] shrink-0">
                                ±{formatRating(d.spread)} pts
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: AMIS & GROUPE */}
        {activeTab === 'amis' && (
          <div className="space-y-6">
            {!authUser ? (
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-8 text-center max-w-md mx-auto space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center mx-auto">
                  <Users className="w-6 h-6 text-red-400" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold">Connecte-toi pour rejoindre ta gang</h3>
                  <p className="text-xs text-zinc-400">
                    Crée ton compte avec ton courriel et ton nom d'utilisateur pour sauvegarder tes notes dans le cloud et partager avec tes amis.
                  </p>
                </div>
                <div className="flex gap-2 justify-center pt-1">
                  <button
                    onClick={() => {
                      setAuthMode('register');
                      setAuthError('');
                      setAuthSuccess('');
                      setShowAuthModal(true);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition"
                  >
                    Créer un compte
                  </button>
                  <button
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError('');
                      setAuthSuccess('');
                      setShowAuthModal(true);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition"
                  >
                    Se connecter
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Profile & Group Code */}
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm flex items-center gap-2">
                        <Edit3 className="w-4 h-4 text-red-500" /> Ton profil
                      </h3>
                      <span className="text-[11px] text-zinc-500">{authUser.email}</span>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">
                        Nom d'utilisateur affiché dans les groupes
                      </label>
                      <input
                        type="text"
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm focus:outline-none focus:border-red-500"
                      />
                    </div>

                    <hr className="border-zinc-800" />

                    {groupCode ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] text-zinc-400">Nom du groupe</p>
                            <p className="text-base font-black text-zinc-100 flex items-center gap-1.5">
                              {groupData?.name || 'Groupe MCU'}
                              {isGroupLeader && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                  <Crown className="w-3 h-3" /> Chef
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-zinc-400">Code de ton groupe (partage-le à tes amis) :</p>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 font-mono text-lg font-black tracking-widest bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2.5 text-center text-red-400">
                            {groupCode}
                          </div>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(groupCode);
                              setCopiedCode(true);
                              setTimeout(() => setCopiedCode(false), 2000);
                            }}
                            className="px-3.5 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition"
                          >
                            {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                          </button>
                        </div>
                        <button
                          onClick={handleLeaveGroup}
                          className="text-xs text-zinc-500 hover:text-red-400 underline"
                        >
                          Quitter ce groupe
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <form onSubmit={handleCreateGroup} className="space-y-2">
                          <input
                            type="text"
                            value={newGroupName}
                            onChange={(e) => setNewGroupName(e.target.value)}
                            placeholder="Nom de ton groupe (ex: Les Avengers du Dimanche)"
                            className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs focus:outline-none focus:border-red-500"
                          />
                          <button
                            type="submit"
                            className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition"
                          >
                            Créer un nouveau groupe d'amis
                          </button>
                        </form>
                        <div className="relative flex items-center py-1">
                          <div className="flex-grow border-t border-zinc-800"></div>
                          <span className="shrink mx-2 text-[10px] text-zinc-500 uppercase">ou rejoindre</span>
                          <div className="flex-grow border-t border-zinc-800"></div>
                        </div>
                        <form onSubmit={handleJoinGroup} className="flex gap-2">
                          <input
                            type="text"
                            value={joinCodeInput}
                            onChange={(e) => setJoinCodeInput(e.target.value)}
                            placeholder="Code d'invitation (ex: MCU-7K4P)"
                            className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs uppercase focus:outline-none focus:border-red-500"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold"
                          >
                            Rejoindre
                          </button>
                        </form>
                      </div>
                    )}

                    {groupError && <p className="text-xs text-red-400">{groupError}</p>}
                  </div>

                  {/* Members list */}
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-400" /> Membres du groupe ({activeGroupMembers.length})
                    </h3>
                    {activeGroupMembers.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        Crée ou rejoins un groupe pour voir les profils et moyennes de tes amis.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activeGroupMembers.map((member) => {
                          const count = Object.values(member.viewingsByMovie || {}).reduce(
                            (a, l) => a + l.length,
                            0
                          );
                          const isMe = member.uid === userId;
                          const isLeaderMember = groupData?.createdBy === member.uid;
                          return (
                            <div
                              key={member.uid}
                              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold flex items-center gap-1.5 flex-wrap">
                                  <span className="truncate">{member.profileName || 'Anonyme'}</span>
                                  {isLeaderMember && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                      <Crown className="w-2.5 h-2.5" /> Chef
                                    </span>
                                  )}
                                  {isMe && <span className="text-[10px] text-red-400">(Toi)</span>}
                                </p>
                                <p className="text-xs text-zinc-400">{count} visionnements</p>
                              </div>
                              {!isMe && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    onClick={() => {
                                      setViewingFriendId(member.uid);
                                      setActiveTab('catalogue');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 text-xs font-semibold border border-indigo-500/30"
                                  >
                                    Voir profil
                                  </button>
                                  {isGroupLeader &&
                                    (confirmingKickId === member.uid ? (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => handleKickMember(member.uid)}
                                          className="px-2 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold transition"
                                        >
                                          Retirer ?
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmingKickId(null)}
                                          className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-semibold transition"
                                        >
                                          Annuler
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmingKickId(member.uid)}
                                        title="Retirer du groupe"
                                        className="p-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/60 border border-zinc-800 hover:border-red-800/60 text-zinc-400 hover:text-red-400 transition"
                                      >
                                        <UserMinus className="w-3.5 h-3.5" />
                                      </button>
                                    ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Group Activity Feed */}
                {groupFeed.length > 0 && (
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-400" /> Fil d'activité du groupe
                    </h3>
                    <div className="space-y-3">
                      {groupFeed.map((item) => (
                        <div
                          key={`${item.memberId}-${item.id}`}
                          onClick={() => setSelectedMovieId(item.movie.id)}
                          className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 hover:border-zinc-700 cursor-pointer flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <p className="text-xs">
                              <strong className="text-indigo-300">{item.memberName}</strong> a regardé{' '}
                              <strong className="text-zinc-100">{item.movie.title}</strong>{' '}
                              <span className="text-zinc-500">({item.date || 'Date inconnue'})</span>
                            </p>
                            {item.notes && <p className="text-xs text-zinc-400 italic">« {item.notes} »</p>}
                          </div>
                          <RatingBadge value={item.rating} size="sm" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* AUTH MODAL (LOGIN / REGISTER / RESET) */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAuthModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={marvelLogo}
                  alt="Marvel Rated"
                  className="w-7 h-7 rounded-lg object-cover ring-1 ring-white/10 shrink-0"
                />
                <h3 className="text-lg font-black">
                  {authMode === 'register'
                    ? 'Créer un compte'
                    : authMode === 'reset'
                    ? 'Mot de passe oublié'
                    : 'Connexion'}
                </h3>
              </div>
              <button onClick={() => setShowAuthModal(false)} className="text-zinc-400 hover:text-zinc-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            {authMode !== 'reset' && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-900 rounded-xl border border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    authMode === 'login' ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Se connecter
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    authMode === 'register' ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Créer un compte
                </button>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              {authMode === 'register' && (
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Nom d'utilisateur</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={authUsername}
                      onChange={(e) => setAuthUsername(e.target.value)}
                      placeholder="Ex: IronWild, Alex_MCU..."
                      className="w-full pl-9 pr-3 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Adresse courriel</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="toi@exemple.com"
                    className="w-full pl-9 pr-3 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              {authMode !== 'reset' && (
                <>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Mot de passe</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Minimum 6 caractères"
                        className="w-full pl-9 pr-3 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm focus:outline-none focus:border-red-500"
                      />
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={stayLoggedIn}
                      onChange={(e) => setStayLoggedIn(e.target.checked)}
                      className="accent-red-600 rounded"
                    />
                    Rester connecté sur cet appareil
                  </label>
                </>
              )}

              {authError && (
                <div className="text-xs text-red-400 bg-red-950/40 border border-red-900/60 rounded-lg p-2.5">
                  {authError}
                </div>
              )}
              {authSuccess && (
                <div className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-900/60 rounded-lg p-2.5">
                  {authSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold transition"
              >
                {authLoading
                  ? 'Chargement...'
                  : authMode === 'register'
                  ? 'Créer mon compte'
                  : authMode === 'reset'
                  ? 'Envoyer le lien de réinitialisation'
                  : 'Me connecter'}
              </button>

              {authMode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('reset');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className="w-full text-center text-xs text-zinc-400 hover:text-zinc-200 underline pt-1"
                >
                  Mot de passe oublié ?
                </button>
              )}

              {authMode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className="w-full text-center text-xs text-zinc-400 hover:text-zinc-200 underline pt-1"
                >
                  Retour à la connexion
                </button>
              )}
            </form>
          </div>
        </div>
      )}

      {/* SERIES FOLDER MODAL (MULTI-SEASON PICKER) */}
      {selectedSeries && !selectedMovie && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedSeriesId(null)}
        >
          <div
            className="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-zinc-800 flex items-start gap-4">
              <div className={`w-20 h-28 rounded-xl overflow-hidden bg-gradient-to-br ${selectedSeries.gradient} shrink-0 flex items-center justify-center ring-1 ring-white/10`}>
                {getPosterForMovie(selectedSeries.coverItem) ? (
                  <img
                    src={getPosterForMovie(selectedSeries.coverItem)}
                    alt={selectedSeries.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Folder className="w-7 h-7 text-white/40" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-400 uppercase tracking-wider">
                      <Folder className="w-3.5 h-3.5" />
                      {selectedSeries.universe === 'mcu' ? 'Série MCU' : 'Série Hors-MCU'} · {selectedSeries.franchise} · {selectedSeries.yearLabel}
                    </span>
                    <h2 className="text-xl font-black mt-0.5">{selectedSeries.title}</h2>
                  </div>
                  <button
                    onClick={() => setSelectedSeriesId(null)}
                    className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <RatingBadge value={selectedSeries.avg} size="lg" />
                  {selectedSeries.groupAvg !== null && activeGroupMembers.length > 1 && (
                    <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-indigo-950/70 border border-indigo-700/50 text-indigo-300 font-semibold">
                      <Users className="w-3.5 h-3.5" />
                      Moyenne groupe : {formatRating(selectedSeries.groupAvg)}/10
                    </span>
                  )}
                </div>

                <ProgressBarRow
                  label={`${selectedSeries.seenCount}/${selectedSeries.totalCount} saisons vues`}
                  meta={selectedSeries.totalViewings > 0 ? `(${selectedSeries.totalViewings} visionnement${selectedSeries.totalViewings > 1 ? 's' : ''})` : ''}
                  valueText={`${Math.round((selectedSeries.seenCount / Math.max(1, selectedSeries.totalCount)) * 100)}%`}
                  pct={(selectedSeries.seenCount / Math.max(1, selectedSeries.totalCount)) * 100}
                  gradient="from-sky-500 to-emerald-400"
                />
              </div>
            </div>

            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Tv className="w-4 h-4 text-sky-400" />
                  Choisis une saison à noter
                </h3>
                <span className="text-[11px] text-zinc-500">
                  {selectedSeries.totalCount} saisons au total
                </span>
              </div>

              <div className="space-y-2.5">
                {selectedSeries.seasons.map((seasonItem) => {
                  const vList = activeViewingsMap[seasonItem.id] || [];
                  const avg = getMovieAverage(vList);
                  const gAvg = groupAveragesByMovie[seasonItem.id];
                  const seasonPoster = getPosterForMovie(seasonItem);
                  const phaseLabel =
                    seasonItem.phase === 'Hors-MCU'
                      ? seasonItem.franchise
                      : seasonItem.phase === 'Defenders'
                      ? 'Saga Defenders'
                      : `Phase ${seasonItem.phase}`;

                  return (
                    <button
                      key={seasonItem.id}
                      type="button"
                      onClick={() => setSelectedMovieId(seasonItem.id)}
                      className="w-full text-left flex items-center gap-3.5 p-3 rounded-xl bg-zinc-900/70 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-500/60 transition group"
                    >
                      <div className={`relative w-12 h-16 rounded-lg overflow-hidden bg-gradient-to-br ${seasonItem.gradient} shrink-0 flex items-center justify-center`}>
                        {seasonPoster ? (
                          <img src={seasonPoster} alt={seasonItem.title} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-xs font-black text-white/80">S{seasonItem.season}</span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-zinc-100 group-hover:text-white">
                            Saison {seasonItem.season}
                          </h4>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 font-semibold">
                            {phaseLabel}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {seasonItem.year} ·{' '}
                          {vList.length > 0
                            ? `${vList.length} visionnement${vList.length > 1 ? 's' : ''}`
                            : 'Pas encore vue'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {gAvg && activeGroupMembers.length > 1 && (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-indigo-300 bg-indigo-950/60 px-2 py-0.5 rounded-full border border-indigo-800/50">
                            <Users className="w-3 h-3" /> {formatRating(gAvg.avg)}
                          </span>
                        )}
                        {avg !== null ? (
                          <RatingBadge value={avg} size="sm" />
                        ) : (
                          <span className="text-[11px] px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-700/80 text-zinc-300 group-hover:border-red-500/60 group-hover:text-red-300 font-semibold transition">
                            Noter
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-zinc-200 transition" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MOVIE / SERIES SEASON DETAIL MODAL */}
      {selectedMovie && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setSelectedMovieId(null);
            setSelectedSeriesId(null);
          }}
        >
          <div
            className="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-zinc-800 flex items-start gap-4">
              <div className={`w-20 h-28 rounded-xl overflow-hidden bg-gradient-to-br ${selectedMovie.gradient} shrink-0 flex items-center justify-center`}>
                {getPosterForMovie(selectedMovie) ? (
                  <img
                    src={getPosterForMovie(selectedMovie)}
                    alt={selectedMovie.title}
                    className="w-full h-full object-cover"
                  />
                ) : selectedMovie.type !== 'movie' ? (
                  <Tv className="w-7 h-7 text-white/40" />
                ) : (
                  <Film className="w-7 h-7 text-white/40" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    {selectedSeriesSiblings.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSeriesId(selectedMovie.seriesId);
                          setSelectedMovieId(null);
                        }}
                        className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 transition"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Dossier {selectedMovie.seriesTitle}
                      </button>
                    )}
                    <div>
                      <span className="text-[11px] font-bold text-red-400 uppercase tracking-wider">
                        {getItemBreadcrumb(selectedMovie)}
                      </span>
                    </div>
                    <h2 className="text-xl font-black mt-0.5">{selectedMovie.title}</h2>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedMovieId(null);
                      setSelectedSeriesId(null);
                    }}
                    className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <RatingBadge value={getMovieAverage(activeViewingsMap[selectedMovie.id])} size="lg" />
                  {groupAveragesByMovie[selectedMovie.id] && activeGroupMembers.length > 1 && (
                    <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-indigo-950/70 border border-indigo-700/50 text-indigo-300 font-semibold">
                      <Users className="w-3.5 h-3.5" />
                      Moyenne groupe : {formatRating(groupAveragesByMovie[selectedMovie.id].avg)}/10
                    </span>
                  )}
                </div>

                {/* Season Switcher when this item belongs to a multi-season series */}
                {selectedSeriesSiblings.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-zinc-800/80">
                    <span className="text-[10px] text-zinc-500 font-semibold mr-1">Saisons :</span>
                    {selectedSeriesSiblings.map((sib) => {
                      const sibAvg = getMovieAverage(activeViewingsMap[sib.id]);
                      const isCurrent = sib.id === selectedMovie.id;
                      return (
                        <button
                          key={sib.id}
                          onClick={() => setSelectedMovieId(sib.id)}
                          className={`text-[11px] px-2.5 py-1 rounded-lg border font-bold transition ${
                            isCurrent
                              ? 'bg-red-600 text-white border-red-500'
                              : sibAvg !== null
                              ? 'bg-zinc-800 text-zinc-200 border-zinc-700 hover:border-red-500/60'
                              : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                          }`}
                        >
                          S{sib.season}
                          {sibAvg !== null && !isCurrent ? ` · ${formatRating(sibAvg)}` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 space-y-5">
              <RatingEvolutionChart viewings={activeViewingsMap[selectedMovie.id]} />

              {!activeFriend && (
                <form
                  onSubmit={handleAddViewing}
                  className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      {editingViewingId ? (
                        <>
                          <Edit3 className="w-4 h-4 text-amber-400" /> Modifier ce visionnement
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4 text-red-500" /> Enregistrer un visionnement
                        </>
                      )}
                    </h3>
                    {editingViewingId && (
                      <button
                        type="button"
                        onClick={cancelEditViewing}
                        className="text-xs text-zinc-400 hover:text-zinc-200 underline"
                      >
                        Annuler
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">
                        Note : <strong className="text-amber-400">{newRating}/10</strong>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="10"
                        step="0.5"
                        value={newRating}
                        onChange={(e) => setNewRating(Number(e.target.value))}
                        className="w-full accent-red-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">
                        Date <span className="text-[10px] text-zinc-500">(recommandée)</span>
                      </label>
                      <input
                        type="date"
                        value={newDate}
                        disabled={newDateUnknown}
                        onChange={(e) => setNewDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                      <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-zinc-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={newDateUnknown}
                          onChange={(e) => setNewDateUnknown(e.target.checked)}
                          className="accent-red-600 rounded"
                        />
                        Je ne sais plus la date
                      </label>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Contexte</label>
                      <select
                        value={newContext}
                        onChange={(e) => setNewContext(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs"
                      >
                        {CONTEXT_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">Tags rapides</label>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_TAGS.map((tag) => {
                        const selected = newTags.includes(tag);
                        return (
                          <button
                            type="button"
                            key={tag}
                            onClick={() => toggleTag(tag)}
                            className={`text-[11px] px-2.5 py-1 rounded-full border transition ${
                              selected
                                ? 'bg-red-600/20 border-red-500 text-red-300'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Annotations / Critique</label>
                    <textarea
                      rows={2}
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder="Ce qui t'a marqué cette fois-ci..."
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs focus:outline-none focus:border-red-500"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className={`flex-1 py-2.5 rounded-xl text-white text-xs font-bold transition ${
                        editingViewingId
                          ? 'bg-amber-600 hover:bg-amber-500'
                          : 'bg-red-600 hover:bg-red-500'
                      }`}
                    >
                      {editingViewingId ? 'Enregistrer les modifications' : 'Ajouter ce visionnement'}
                    </button>
                    {editingViewingId && (
                      <button
                        type="button"
                        onClick={cancelEditViewing}
                        className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition"
                      >
                        Annuler
                      </button>
                    )}
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">
                  Historique ({(activeViewingsMap[selectedMovie.id] || []).length})
                </h3>
                {(activeViewingsMap[selectedMovie.id] || []).length === 0 ? (
                  <p className="text-xs text-zinc-500">Aucun visionnement enregistré pour ce titre.</p>
                ) : (
                  [...(activeViewingsMap[selectedMovie.id] || [])]
                    .reverse()
                    .map((v, idx, arr) => (
                      <div
                        key={v.id}
                        className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs text-zinc-400">
                            <span className="font-bold text-zinc-200">#{arr.length - idx}</span>
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{v.date || 'Date inconnue'}</span>
                            <span>· {v.context}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <RatingBadge value={v.rating} size="sm" />
                            {!activeFriend && (
                              <>
                                {confirmingDeleteId === v.id ? (
                                  <div className="flex items-center gap-1 ml-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteViewing(selectedMovie.id, v.id)}
                                      className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold transition"
                                    >
                                      Supprimer ?
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmingDeleteId(null)}
                                      className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-semibold transition"
                                    >
                                      Annuler
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => startEditViewing(v)}
                                      title="Modifier cette review"
                                      className={`p-1 rounded transition ${
                                        editingViewingId === v.id
                                          ? 'text-amber-400 bg-amber-500/10'
                                          : 'text-zinc-500 hover:text-amber-400'
                                      }`}
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmingDeleteId(v.id)}
                                      title="Supprimer cette review"
                                      className="p-1 text-zinc-500 hover:text-red-400 transition"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                        {v.tags?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {v.tags.map((t) => (
                              <span
                                key={t}
                                className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                        {v.notes && <p className="text-xs text-zinc-300">{v.notes}</p>}
                      </div>
                    ))
                )}
              </div>

              {activeGroupMembers.length > 1 && (
                <div className="space-y-2 pt-2 border-t border-zinc-800">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-400" /> Avis du groupe
                  </h3>
                  {activeGroupMembers
                    .filter((m) => m.uid !== userId && (m.viewingsByMovie?.[selectedMovie.id]?.length || 0) > 0)
                    .map((m) => {
                      const list = m.viewingsByMovie[selectedMovie.id];
                      const avg = getMovieAverage(list);
                      const lastNote = list[list.length - 1]?.notes;
                      return (
                        <div
                          key={m.uid}
                          className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-900/50 flex items-start justify-between gap-3"
                        >
                          <div>
                            <p className="text-xs font-bold text-indigo-200">
                              {m.profileName} ({list.length}x vu)
                            </p>
                            {lastNote && <p className="text-xs text-zinc-300 mt-1">« {lastNote} »</p>}
                          </div>
                          <RatingBadge value={avg} size="sm" />
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
