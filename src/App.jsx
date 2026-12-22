import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Film,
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
  CloudOff,
  Edit3,
  LogIn,
  LogOut,
  User,
  Mail,
  Lock,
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
import { MCU_MOVIES, CONTEXT_OPTIONS as BASE_CONTEXT_OPTIONS, QUICK_TAGS as BASE_QUICK_TAGS } from './data/mcuMovies';
import marvelLogo from './logo.png';

const CONTEXT_OPTIONS = Array.from(new Set([...BASE_CONTEXT_OPTIONS, 'Autre']));
const QUICK_TAGS = Array.from(new Set([...BASE_QUICK_TAGS, 'Overrated', 'Underrated']));

const LOCAL_STORAGE_KEY = 'marvelvault_data_v1';
const POSTER_CACHE_KEY = 'marvelvault_posters_v1';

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
  if (val === null || val === undefined) return '—';
  return Number(val).toFixed(1).replace(/\.0$/, '');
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

  // Wikipedia poster cache
  const [wikiPosters, setWikiPosters] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(POSTER_CACHE_KEY) || '{}');
    } catch {
      return {};
    }
  });

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [phaseFilter, setPhaseFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('release');

  // Modals
  const [selectedMovieId, setSelectedMovieId] = useState(null);

  // Viewing form inside Movie Modal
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
            // New account: initialize with displayName & any local viewings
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

  // 4a. Listen to Group Document in real time (name, leader, official members list)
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
        // If current user was removed by the leader, exit group cleanly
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

  // 5. Fetch Wikipedia posters in batches
  useEffect(() => {
    let cancelled = false;
    const missing = MCU_MOVIES.filter((m) => m.wiki && !wikiPosters[m.id]);
    if (missing.length === 0) return;

    async function fetchPosters() {
      const updated = { ...wikiPosters };
      let changed = false;

      for (const movie of missing) {
        if (cancelled) break;
        try {
          const res = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${movie.wiki}`
          );
          if (res.ok) {
            const data = await res.json();
            const imgUrl = data.thumbnail?.source || data.originalimage?.source;
            if (imgUrl) {
              updated[movie.id] = imgUrl;
              changed = true;
            }
          }
        } catch {
          // ignore network errors
        }
      }

      if (!cancelled && changed) {
        setWikiPosters(updated);
        try {
          localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(updated));
        } catch {
          // ignore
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

  // Official MCU movie list
  const allMovies = MCU_MOVIES;

  // Filter members to only those still in the group's official members list
  const activeGroupMembers = useMemo(() => {
    if (!groupData || !Array.isArray(groupData.members)) return groupMembers;
    return groupMembers.filter((m) => groupData.members.includes(m.uid));
  }, [groupMembers, groupData]);

  const isGroupLeader = Boolean(groupData && userId && groupData.createdBy === userId);

  // Active dataset (mine or a friend's profile)
  const activeFriend = useMemo(() => {
    if (!viewingFriendId) return null;
    return activeGroupMembers.find((m) => m.uid === viewingFriendId) || null;
  }, [viewingFriendId, activeGroupMembers]);

  const activeViewingsMap = activeFriend
    ? activeFriend.viewingsByMovie || {}
    : viewingsByMovie;

  // Group averages per movie
  const groupAveragesByMovie = useMemo(() => {
    if (activeGroupMembers.length === 0) return {};
    const result = {};
    for (const movie of allMovies) {
      const memberAverages = [];
      for (const member of activeGroupMembers) {
        const avg = getMovieAverage(member.viewingsByMovie?.[movie.id]);
        if (avg !== null) memberAverages.push(avg);
      }
      if (memberAverages.length > 0) {
        const sum = memberAverages.reduce((a, b) => a + b, 0);
        result[movie.id] = {
          avg: Math.round((sum / memberAverages.length) * 10) / 10,
          count: memberAverages.length,
        };
      }
    }
    return result;
  }, [activeGroupMembers, allMovies]);

  // Filtered & sorted movies for Catalogue
  const filteredMovies = useMemo(() => {
    return allMovies
      .filter((m) => {
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          if (!m.title.toLowerCase().includes(q) && !String(m.year).includes(q)) return false;
        }
        if (phaseFilter !== 'all') {
          if (phaseFilter === 'hors-mcu') {
            if (m.phase !== 'Hors-MCU') return false;
          } else if (String(m.phase) !== phaseFilter) {
            return false;
          }
        }
        const vList = activeViewingsMap[m.id] || [];
        if (statusFilter === 'seen' && vList.length === 0) return false;
        if (statusFilter === 'unseen' && vList.length > 0) return false;
        if (statusFilter === 'rewatched' && vList.length < 2) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'rating-desc') {
          const avgA = getMovieAverage(activeViewingsMap[a.id]) ?? -1;
          const avgB = getMovieAverage(activeViewingsMap[b.id]) ?? -1;
          return avgB - avgA;
        }
        if (sortBy === 'views-desc') {
          return (activeViewingsMap[b.id]?.length || 0) - (activeViewingsMap[a.id]?.length || 0);
        }
        if (sortBy === 'year-desc') return b.year - a.year;
        return 0;
      });
  }, [allMovies, searchQuery, phaseFilter, statusFilter, sortBy, activeViewingsMap]);

  // Ranked movies (Top Classement)
  const rankedMovies = useMemo(() => {
    return allMovies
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
  }, [allMovies, activeViewingsMap]);

  // Chronological journal
  const journalEntries = useMemo(() => {
    const entries = [];
    for (const m of allMovies) {
      const list = activeViewingsMap[m.id] || [];
      list.forEach((v, idx) => {
        entries.push({ ...v, movie: m, watchNumber: idx + 1 });
      });
    }
    return entries.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [allMovies, activeViewingsMap]);

  // Group feed
  const groupFeed = useMemo(() => {
    const entries = [];
    for (const member of activeGroupMembers) {
      const map = member.viewingsByMovie || {};
      for (const [movieId, list] of Object.entries(map)) {
        const movie = allMovies.find((m) => m.id === movieId);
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
  }, [activeGroupMembers, allMovies]);

  // Stats
  const stats = useMemo(() => {
    const seenMovies = allMovies.filter((m) => (activeViewingsMap[m.id]?.length || 0) > 0);
    const totalViewings = Object.values(activeViewingsMap).reduce((a, l) => a + l.length, 0);
    const allRatings = Object.values(activeViewingsMap)
      .flat()
      .map((v) => Number(v.rating || 0));
    const globalAvg =
      allRatings.length > 0
        ? Math.round((allRatings.reduce((a, b) => a + b, 0) / allRatings.length) * 10) / 10
        : null;

    const byPhase = [1, 2, 3, 4, 5, 6].map((phase) => {
      const moviesInPhase = MCU_MOVIES.filter((m) => m.phase === phase);
      const avgs = moviesInPhase
        .map((m) => getMovieAverage(activeViewingsMap[m.id]))
        .filter((x) => x !== null);
      return {
        phase,
        seen: avgs.length,
        total: moviesInPhase.length,
        avg: avgs.length > 0 ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10 : null,
      };
    });

    const mostRewatched = [...allMovies]
      .map((m) => ({ ...m, count: activeViewingsMap[m.id]?.length || 0 }))
      .filter((m) => m.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      seenCount: seenMovies.length,
      totalCount: allMovies.length,
      totalViewings,
      globalAvg,
      byPhase,
      mostRewatched,
    };
  }, [allMovies, activeViewingsMap]);

  const selectedMovie = allMovies.find((m) => m.id === selectedMovieId) || null;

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
    return movie.posterUrl || wikiPosters[movie.id] || null;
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
                {stats.seenCount}/{stats.totalCount} films vus · {stats.totalViewings} visionnements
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
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3 bg-zinc-900/70 border border-zinc-800/80 p-3 rounded-xl">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un film ou une année..."
                  className="w-full pl-9 pr-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm focus:outline-none focus:border-red-500"
                />
              </div>

              <select
                value={phaseFilter}
                onChange={(e) => setPhaseFilter(e.target.value)}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-medium focus:outline-none focus:border-red-500"
              >
                <option value="all">Toutes les phases</option>
                {[1, 2, 3, 4, 5, 6].map((p) => (
                  <option key={p} value={String(p)}>
                    Phase {p}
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
                <option value="release">Ordre de sortie MCU</option>
                <option value="rating-desc">Meilleure moyenne</option>
                <option value="views-desc">Plus revus</option>
                <option value="year-desc">Plus récents</option>
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {filteredMovies.map((movie) => {
                const viewings = activeViewingsMap[movie.id] || [];
                const avg = getMovieAverage(viewings);
                const groupAvg = groupAveragesByMovie[movie.id];
                const poster = getPosterForMovie(movie);

                return (
                  <div
                    key={movie.id}
                    onClick={() => setSelectedMovieId(movie.id)}
                    className="group relative rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800/80 hover:border-red-500/60 transition-all cursor-pointer flex flex-col shadow-lg hover:shadow-red-950/30 hover:-translate-y-0.5"
                  >
                    <div className={`relative aspect-[2/3] bg-gradient-to-br ${movie.gradient} overflow-hidden`}>
                      {poster ? (
                        <img
                          src={poster}
                          alt={movie.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                          <Film className="w-8 h-8 text-white/30 mb-2" />
                          <span className="text-xs font-bold text-white/80 line-clamp-3">
                            {movie.title}
                          </span>
                        </div>
                      )}

                      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-zinc-950 via-zinc-950/60 to-transparent" />

                      <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-1">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/80 backdrop-blur text-zinc-300 border border-zinc-700/60">
                          {movie.phase === 'Hors-MCU' ? 'Hors-MCU' : `Phase ${movie.phase}`}
                        </span>
                        {viewings.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/85 backdrop-blur text-zinc-200 border border-zinc-700/60">
                            <Eye className="w-3 h-3 text-red-400" />
                            {viewings.length}x
                          </span>
                        )}
                      </div>

                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                        {avg !== null ? (
                          <RatingBadge value={avg} size="sm" />
                        ) : (
                          <span className="text-[10px] text-zinc-400 bg-zinc-950/70 px-2 py-0.5 rounded-full">
                            Non vu
                          </span>
                        )}


                      </div>
                    </div>

                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                      <h3 className="text-xs font-bold text-zinc-100 line-clamp-2 leading-snug">
                        {movie.title}
                      </h3>
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>{movie.year}</span>
                        {groupAvg && activeGroupMembers.length > 1 && (
                          <span className="text-indigo-300 flex items-center gap-1">
                            <Users className="w-3 h-3" /> {formatRating(groupAvg.avg)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: CLASSEMENT TOP */}
        {activeTab === 'classement' && (
          <div className="space-y-6">
            {rankedMovies.length === 0 ? (
              <div className="text-center py-16 bg-zinc-900/50 border border-zinc-800 rounded-2xl">
                <Trophy className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                <p className="text-zinc-300 font-semibold">Aucun film noté pour le moment</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Clique sur un film dans le catalogue pour enregistrer ton premier visionnement.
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
                            {movie.year} · {movie.phase === 'Hors-MCU' ? 'Hors-MCU' : `Phase ${movie.phase}`} ·{' '}
                            {movie.viewings.length}x vu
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
          <div className="space-y-3">
            {journalEntries.length === 0 ? (
              <div className="text-center py-16 bg-zinc-900/50 border border-zinc-800 rounded-2xl">
                <BookOpen className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                <p className="text-zinc-300 font-semibold">Ton journal de visionnements est vide</p>
              </div>
            ) : (
              journalEntries.map((entry) => {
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
                          <h4 className="font-bold text-sm">{entry.movie.title}</h4>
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
              })
            )}
          </div>
        )}

        {/* TAB 4: STATISTIQUES */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Films vus</p>
                <p className="text-2xl font-black mt-1">
                  {stats.seenCount} <span className="text-sm text-zinc-500">/ {stats.totalCount}</span>
                </p>
              </div>
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Total visionnements</p>
                <p className="text-2xl font-black mt-1">{stats.totalViewings}</p>
              </div>
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Moyenne globale</p>
                <p className="text-2xl font-black mt-1 text-amber-400">
                  {stats.globalAvg !== null ? `${formatRating(stats.globalAvg)}/10` : '—'}
                </p>
              </div>
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Progression MCU</p>
                <p className="text-2xl font-black mt-1 text-red-400">
                  {Math.round((stats.seenCount / Math.max(1, stats.totalCount)) * 100)}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                <h3 className="font-bold text-sm">Moyenne par Phase MCU</h3>
                <div className="space-y-3">
                  {stats.byPhase.map((p) => (
                    <div key={p.phase} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">
                          Phase {p.phase}{' '}
                          <span className="text-zinc-500">
                            ({p.seen}/{p.total} vus)
                          </span>
                        </span>
                        <span className="font-bold text-zinc-200">
                          {p.avg !== null ? `${formatRating(p.avg)}/10` : '—'}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-red-600 to-amber-500 rounded-full transition-all"
                          style={{ width: `${p.avg !== null ? (p.avg / 10) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
                <h3 className="font-bold text-sm">Films les plus revus</h3>
                {stats.mostRewatched.length === 0 ? (
                  <p className="text-xs text-zinc-500">Aucun visionnement enregistré.</p>
                ) : (
                  <div className="space-y-2.5">
                    {stats.mostRewatched.map((m) => (
                      <div
                        key={m.id}
                        onClick={() => setSelectedMovieId(m.id)}
                        className="flex items-center justify-between text-xs bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-2.5 cursor-pointer hover:border-zinc-700"
                      >
                        <span className="font-semibold truncate">{m.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-red-600/20 text-red-400 font-bold">
                          {m.count}x
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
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
                                  {isGroupLeader && (
                                    confirmingKickId === member.uid ? (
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
                                    )
                                  )}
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

      {/* MOVIE DETAIL MODAL */}
      {selectedMovie && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedMovieId(null)}
        >
          <div
            className="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-zinc-800 flex items-start gap-4">
              <div className={`w-20 h-28 rounded-xl overflow-hidden bg-gradient-to-br ${selectedMovie.gradient} shrink-0`}>
                {getPosterForMovie(selectedMovie) && (
                  <img
                    src={getPosterForMovie(selectedMovie)}
                    alt={selectedMovie.title}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold text-red-400 uppercase tracking-wider">
                      {selectedMovie.phase === 'Hors-MCU' ? 'Hors-MCU' : `Phase ${selectedMovie.phase}`} · {selectedMovie.year}
                    </span>
                    <h2 className="text-xl font-black mt-0.5">{selectedMovie.title}</h2>
                  </div>
                  <button
                    onClick={() => setSelectedMovieId(null)}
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
                  <p className="text-xs text-zinc-500">Aucun visionnement enregistré pour ce film.</p>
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
