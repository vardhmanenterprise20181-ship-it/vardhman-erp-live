import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LayoutDashboard,
  Briefcase,
  Users,
  UserPlus,
  FileText,
  ClipboardList,
  Bell,
  Package,
  Tags,
  SlidersHorizontal,
  History,
  Search,
  LogOut,
  Plus,
  ChevronDown,
  ChevronRight,
  Download,
  Upload,
  CheckCircle2,
  Trash2,
  Edit3,
  Shield,
  ShoppingCart,
  Truck,
  Wallet,
  X,
  KeyRound,
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot,
  collection,
} from 'firebase/firestore';

// ============================================================================
// CLOUD DATABASE INITIALIZATION (Lifetime persistence across devices)
// ============================================================================
const SHARED_APP_ID = 'vardhman-enterprise-erp';
let cloudDb = null;
let cloudAuth = null;

// Accepts strict JSON, JS `const firebaseConfig = { ... };`, single quotes,
// unquoted keys, smart quotes, and trailing commas.
const parseFirebaseConfigInput = (input) => {
  if (!input) return null;
  let text = String(input)
    .replace(/^\uFEFF/, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();

  if (!text) return null;

  // Strip JS wrapper like `const firebaseConfig =` or `export default`
  text = text
    .replace(/^\s*(export\s+default\s+|(const|let|var)\s+[A-Za-z0-9_$]+\s*=\s*)/i, '')
    .replace(/;\s*$/, '')
    .trim();

  // Extract `{ ... }` block if surrounded by extra text
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1);
  }

  // First try strict JSON (after removing trailing commas)
  const noTrailingCommas = text.replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.parse(noTrailingCommas);
  } catch {
    // Convert JS object literal keys/quotes to JSON
    const jsonLike = noTrailingCommas
      .replace(/([{,]\s*)([A-Za-z0-9_$-]+)\s*:/g, '$1"$2":')
      .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, inner) =>
        `"${inner.replace(/"/g, '\\"')}"`
      );
    return JSON.parse(jsonLike);
  }
};

const getSavedFirebaseConfig = () => {
  try {
    if (typeof __firebase_config !== 'undefined') {
      return typeof __firebase_config === 'string'
        ? parseFirebaseConfigInput(__firebase_config)
        : __firebase_config;
    }
    const custom = localStorage.getItem('ve_erp_custom_firebase_config');
    return custom ? parseFirebaseConfigInput(custom) : null;
  } catch {
    return null;
  }
};

const activeFirebaseConfig = getSavedFirebaseConfig();

try {
  if (activeFirebaseConfig && activeFirebaseConfig.apiKey && activeFirebaseConfig.projectId) {
    const fbApp = initializeApp(activeFirebaseConfig);
    cloudDb = getFirestore(fbApp);
    cloudAuth = getAuth(fbApp);
  }
} catch {
  // Gracefully fall back to localStorage if cloud config is unavailable
}

// ============================================================================
// HELPERS & CONSTANTS
// ============================================================================
const loadState = (key, fallback) => {
  try {
    const raw = localStorage.getItem(`ve_erp_${key}`);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const uid = (prefix = 'id') => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const formatINR = (num) => {
  const n = Number(num) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n);
};

const getInitials = (name = 'VE') =>
  name
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'VE';

const ROLES = ['Owner / Admin', 'Sales', 'Inventory'];

export default function App() {
  // Auth & Users
  const [users, setUsers] = useState(() => loadState('users', []));
  const [currentUserId, setCurrentUserId] = useState(() => loadState('currentUserId', null));
  const [savedCreds, setSavedCreds] = useState(() => loadState('savedCreds', []));
  const [autoSignIn, setAutoSignIn] = useState(() => loadState('autoSignIn', false));
  const [authMode, setAuthMode] = useState('login');
  const [authError, setAuthError] = useState('');

  // Login Form
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberCred, setRememberCred] = useState(true);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const autoSignInRanRef = useRef(false);

  // Register Form
  const [regName, setRegName] = useState('');
  const [regUserId, setRegUserId] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState('Owner / Admin');

  // Cloud Sync
  const [cloudUser, setCloudUser] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const cloudHydratedRef = useRef(false);

  // ERP Data (Starts completely blank)
  const [categories, setCategories] = useState(() => loadState('categories', []));
  const [products, setProducts] = useState(() => loadState('products', []));
  const [specs, setSpecs] = useState(() => loadState('specs', []));
  const [customers, setCustomers] = useState(() => loadState('customers', []));
  const [leads, setLeads] = useState(() => loadState('leads', []));
  const [quotations, setQuotations] = useState(() => loadState('quotations', []));
  const [orders, setOrders] = useState(() => loadState('orders', []));
  const [purchaseOrders, setPurchaseOrders] = useState(() => loadState('purchaseOrders', []));
  const [payments, setPayments] = useState(() => loadState('payments', []));
  const [followups, setFollowups] = useState(() => loadState('followups', []));
  const [history, setHistory] = useState(() => loadState('history', []));

  // UI Navigation
  const [activeView, setActiveView] = useState('dashboard');
  const [salesOpen, setSalesOpen] = useState(true);
  const [inventoryOpen, setInventoryOpen] = useState(true);
  const [, setSearchOpen] = useState(false);
  const [toast, setToast] = useState('');
  const searchInputRef = useRef(null);

  // Modals / Forms
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [newQuoteCustomer, setNewQuoteCustomer] = useState('');
  const [newQuoteDesc, setNewQuoteDesc] = useState('');
  const [newQuoteAmount, setNewQuoteAmount] = useState('');

  const [editingUser, setEditingUser] = useState(null);
  const [quickForm, setQuickForm] = useState({ name: '', detail: '', value: '' });
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [customConfigText, setCustomConfigText] = useState(() => {
    try {
      return localStorage.getItem('ve_erp_custom_firebase_config') || '';
    } catch {
      return '';
    }
  });

  const currentUser = useMemo(
    () => users.find((u) => u.id === currentUserId) || null,
    [users, currentUserId]
  );

  const isOwner = currentUser?.role === 'Owner / Admin';

  const showToast = (msg) => {
    setToast(String(msg));
    setTimeout(() => setToast(''), 3500);
  };

  const logHistory = (action, entity) => {
    setHistory((prev) => [
      {
        id: uid('hist'),
        action,
        entity,
        by: currentUser?.name || 'System',
        at: new Date().toLocaleString('en-IN'),
      },
      ...prev,
    ]);
  };

  // Persist to localStorage
  useEffect(() => { localStorage.setItem('ve_erp_users', JSON.stringify(users)); }, [users]);
  useEffect(() => { localStorage.setItem('ve_erp_currentUserId', JSON.stringify(currentUserId)); }, [currentUserId]);
  useEffect(() => { localStorage.setItem('ve_erp_savedCreds', JSON.stringify(savedCreds)); }, [savedCreds]);
  useEffect(() => { localStorage.setItem('ve_erp_autoSignIn', JSON.stringify(autoSignIn)); }, [autoSignIn]);
  useEffect(() => { localStorage.setItem('ve_erp_categories', JSON.stringify(categories)); }, [categories]);
  useEffect(() => { localStorage.setItem('ve_erp_products', JSON.stringify(products)); }, [products]);
  useEffect(() => { localStorage.setItem('ve_erp_specs', JSON.stringify(specs)); }, [specs]);
  useEffect(() => { localStorage.setItem('ve_erp_customers', JSON.stringify(customers)); }, [customers]);
  useEffect(() => { localStorage.setItem('ve_erp_leads', JSON.stringify(leads)); }, [leads]);
  useEffect(() => { localStorage.setItem('ve_erp_quotations', JSON.stringify(quotations)); }, [quotations]);
  useEffect(() => { localStorage.setItem('ve_erp_orders', JSON.stringify(orders)); }, [orders]);
  useEffect(() => { localStorage.setItem('ve_erp_purchaseOrders', JSON.stringify(purchaseOrders)); }, [purchaseOrders]);
  useEffect(() => { localStorage.setItem('ve_erp_payments', JSON.stringify(payments)); }, [payments]);
  useEffect(() => { localStorage.setItem('ve_erp_followups', JSON.stringify(followups)); }, [followups]);
  useEffect(() => { localStorage.setItem('ve_erp_history', JSON.stringify(history)); }, [history]);

  // Cross-tab sync
  useEffect(() => {
    const onStorage = (e) => {
      if (!e.key?.startsWith('ve_erp_') || !e.newValue) return;
      try {
        const val = JSON.parse(e.newValue);
        const map = {
          ve_erp_users: setUsers,
          ve_erp_categories: setCategories,
          ve_erp_products: setProducts,
          ve_erp_specs: setSpecs,
          ve_erp_customers: setCustomers,
          ve_erp_leads: setLeads,
          ve_erp_quotations: setQuotations,
          ve_erp_orders: setOrders,
          ve_erp_purchaseOrders: setPurchaseOrders,
          ve_erp_payments: setPayments,
          ve_erp_followups: setFollowups,
          ve_erp_history: setHistory,
        };
        if (map[e.key] && Array.isArray(val)) map[e.key](val);
      } catch {
        // Ignore parse error
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Keyboard shortcut Ctrl+K
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Auto Sign-In once on load
  useEffect(() => {
    if (autoSignInRanRef.current) return;
    autoSignInRanRef.current = true;
    if (autoSignIn && !currentUserId && savedCreds.length > 0 && users.length > 0) {
      const cred = savedCreds[0];
      const match = users.find(
        (u) => u.userId.toLowerCase() === cred.userId.toLowerCase() && u.password === cred.password
      );
      if (match) setCurrentUserId(match.id);
    }
  }, [autoSignIn, currentUserId, savedCreds, users]);

  // Firebase Auth
  useEffect(() => {
    if (!cloudAuth) return;
    let active = true;
    const unsub = onAuthStateChanged(cloudAuth, (user) => {
      if (!active) return;
      setCloudUser(user || null);
      if (user) setCloudError('');
    });
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(cloudAuth, __initial_auth_token);
        } else {
          await signInAnonymously(cloudAuth);
        }
      } catch (err) {
        if (active) {
          setCloudError(err?.message || 'Enable Anonymous Auth in Firebase Console.');
        }
      }
    };
    initAuth();
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const saveCloudSlice = async (sliceKey, value) => {
    if (!cloudDb || !cloudUser) return;
    try {
      const ref = doc(cloudDb, 'artifacts', SHARED_APP_ID, 'public', 'data', 'erp_state', sliceKey);
      await setDoc(ref, { items: JSON.stringify(value), updatedAt: Date.now() }, { merge: true });
      setCloudError('');
    } catch (err) {
      setCloudError(err?.message || 'Firestore write blocked. Check security rules.');
    }
  };

  const pushAllLocalToCloud = async () => {
    if (!cloudDb || !cloudUser) {
      showToast('Connect Firebase first to push data');
      return;
    }
    const snapshots = [
      ['users', users],
      ['categories', categories],
      ['products', products],
      ['specs', specs],
      ['customers', customers],
      ['leads', leads],
      ['quotations', quotations],
      ['orders', orders],
      ['purchaseOrders', purchaseOrders],
      ['payments', payments],
      ['followups', followups],
      ['history', history],
    ];
    await Promise.all(snapshots.map(([k, v]) => saveCloudSlice(k, v)));
    cloudHydratedRef.current = true;
    showToast('All local data synced to Cloud');
  };

  useEffect(() => {
    if (!cloudDb || !cloudUser) return;
    const colRef = collection(cloudDb, 'artifacts', SHARED_APP_ID, 'public', 'data', 'erp_state');
    const unsub = onSnapshot(
      colRef,
      (snapshot) => {
        const setterMap = {
          users: setUsers,
          categories: setCategories,
          products: setProducts,
          specs: setSpecs,
          customers: setCustomers,
          leads: setLeads,
          quotations: setQuotations,
          orders: setOrders,
          purchaseOrders: setPurchaseOrders,
          payments: setPayments,
          followups: setFollowups,
          history: setHistory,
        };
        snapshot.forEach((d) => {
          const setter = setterMap[d.id];
          const raw = d.data()?.items;
          if (setter && typeof raw === 'string') {
            try {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) setter(parsed);
            } catch {
              // Ignore malformed slice
            }
          }
        });
        cloudHydratedRef.current = true;
        setCloudReady(true);
        setCloudError('');
      },
      (err) => {
        setCloudReady(false);
        setCloudError(err?.message || 'Firestore read blocked. Check security rules.');
      }
    );
    return () => unsub();
  }, [cloudUser]);

  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('users', users); }, [users, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('categories', categories); }, [categories, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('products', products); }, [products, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('specs', specs); }, [specs, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('customers', customers); }, [customers, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('leads', leads); }, [leads, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('quotations', quotations); }, [quotations, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('orders', orders); }, [orders, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('purchaseOrders', purchaseOrders); }, [purchaseOrders, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('payments', payments); }, [payments, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('followups', followups); }, [followups, cloudUser]);
  useEffect(() => { if (cloudHydratedRef.current) saveCloudSlice('history', history); }, [history, cloudUser]);

  // ============================================================================
  // AUTH HANDLERS
  // ============================================================================
  const saveCredentialEntry = (userId, password) => {
    setSavedCreds((prev) => {
      const filtered = prev.filter((c) => c.userId.toLowerCase() !== userId.toLowerCase());
      return [{ userId, password }, ...filtered];
    });
  };

  const handleRegister = (e) => {
    e.preventDefault();
    setAuthError('');
    const name = regName.trim();
    const userId = regUserId.trim();
    const email = regEmail.trim();
    const password = regPassword;

    if (!name || !userId || !password) {
      setAuthError('Please enter Name, User ID, and Password.');
      return;
    }
    const exists = users.some((u) => u.userId.toLowerCase() === userId.toLowerCase());
    if (exists) {
      setAuthError('That User ID is already registered. Choose a unique User ID.');
      return;
    }
    const newUser = {
      id: uid('usr'),
      name,
      userId,
      email,
      password,
      role: regRole,
      createdAt: new Date().toLocaleDateString('en-IN'),
    };
    const nextUsers = [...users, newUser];
    localStorage.setItem('ve_erp_users', JSON.stringify(nextUsers));
    localStorage.setItem('ve_erp_currentUserId', JSON.stringify(newUser.id));
    setUsers(nextUsers);
    setCurrentUserId(newUser.id);
    if (rememberCred) saveCredentialEntry(userId, password);
    showToast(`Welcome, ${name}!`);
  };

  const handleLogin = (e) => {
    e.preventDefault();
    setAuthError('');
    const idVal = loginId.trim().toLowerCase();
    const found = users.find(
      (u) =>
        (u.userId.toLowerCase() === idVal || (u.email && u.email.toLowerCase() === idVal)) &&
        u.password === loginPassword
    );
    if (!found) {
      setAuthError('Invalid User ID / Email or Password.');
      return;
    }
    setCurrentUserId(found.id);
    if (rememberCred) saveCredentialEntry(found.userId, found.password);
    showToast(`Signed in as ${found.name}`);
  };

  const handleLogout = () => {
    setAutoSignIn(false);
    setCurrentUserId(null);
    setAuthMode('login');
  };

  const handleSaveUserEdit = (e) => {
    e.preventDefault();
    if (!editingUser) return;
    const trimmedId = editingUser.userId.trim();
    const trimmedName = editingUser.name.trim();
    if (!trimmedId || !trimmedName) return;
    const dup = users.some(
      (u) => u.id !== editingUser.id && u.userId.toLowerCase() === trimmedId.toLowerCase()
    );
    if (dup) {
      showToast('User ID already exists');
      return;
    }
    setUsers((prev) =>
      prev.map((u) =>
        u.id === editingUser.id
          ? { ...u, name: trimmedName, userId: trimmedId, email: editingUser.email, role: editingUser.role }
          : u
      )
    );
    setEditingUser(null);
    showToast('User updated');
  };

  // ============================================================================
  // BACKUP & RESTORE
  // ============================================================================
  const handleExportBackup = () => {
    try {
      const backup = {
        app: 'vardhman-enterprise-erp',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
          users,
          categories,
          products,
          specs,
          customers,
          leads,
          quotations,
          orders,
          purchaseOrders,
          payments,
          followups,
          history,
          savedCreds,
        },
        users,
        categories,
        products,
        specs,
        customers,
        leads,
        quotations,
        orders,
        purchaseOrders,
        payments,
        followups,
        history,
      };
      const jsonStr = JSON.stringify(backup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vardhman-erp-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Backup JSON downloaded');
    } catch {
      showToast('Failed to export backup JSON');
    }
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawText = String(reader.result || '').replace(/^\uFEFF/, '').trim();
        if (!rawText) {
          showToast('Backup file is empty');
          return;
        }
        const parsed = JSON.parse(rawText);
        if (!parsed || typeof parsed !== 'object') {
          showToast('Invalid JSON structure');
          return;
        }
        const source = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
        const sliceMap = [
          ['users', setUsers],
          ['categories', setCategories],
          ['products', setProducts],
          ['specs', setSpecs],
          ['customers', setCustomers],
          ['leads', setLeads],
          ['quotations', setQuotations],
          ['orders', setOrders],
          ['purchaseOrders', setPurchaseOrders],
          ['payments', setPayments],
          ['followups', setFollowups],
          ['history', setHistory],
          ['savedCreds', setSavedCreds],
        ];
        let restoredSlices = 0;
        sliceMap.forEach(([key, setter]) => {
          if (Array.isArray(source[key])) {
            setter(source[key]);
            restoredSlices += 1;
          }
        });
        if (restoredSlices === 0) {
          showToast('No ERP data arrays found in JSON');
          return;
        }
        if (Array.isArray(source.users) && source.users.length > 0) {
          const stillExists = source.users.some((u) => u.id === currentUserId);
          if (!stillExists) {
            setCurrentUserId(source.users[0].id);
          }
        }
        cloudHydratedRef.current = true;
        showToast(`Backup restored (${restoredSlices} sections)`);
      } catch {
        showToast('Invalid JSON file. Check syntax and try again.');
      }
    };
    reader.onerror = () => {
      showToast('Could not read selected file');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveCloudConfig = (e) => {
    e.preventDefault();
    try {
      const cleaned = customConfigText.trim();
      if (!cleaned) {
        localStorage.removeItem('ve_erp_custom_firebase_config');
        showToast('Cloud config cleared. Reloading...');
        setTimeout(() => window.location.reload(), 600);
        return;
      }
      const parsed = parseFirebaseConfigInput(cleaned);
      if (!parsed || typeof parsed !== 'object' || !parsed.apiKey || !parsed.projectId) {
        showToast('Config must include apiKey and projectId.');
        return;
      }
      const formatted = JSON.stringify(parsed, null, 2);
      localStorage.setItem('ve_erp_custom_firebase_config', formatted);
      setCustomConfigText(formatted);
      showToast('Firebase config saved! Reloading...');
      setTimeout(() => window.location.reload(), 800);
    } catch {
      showToast('Invalid config. Paste the { apiKey, projectId, ... } block from Firebase.');
    }
  };

  // ============================================================================
  // ERP ACTIONS
  // ============================================================================
  const handleSaveQuotation = (e) => {
    e.preventDefault();
    const base = Number(newQuoteAmount) || 0;
    const gst = Math.round(base * 0.18);
    const total = base + gst;
    const q = {
      id: uid('qt'),
      number: `QT-${String(quotations.length + 1).padStart(3, '0')}`,
      customer: newQuoteCustomer.trim() || 'Walk-in Customer',
      description: newQuoteDesc.trim() || 'Industrial Fasteners',
      subtotal: base,
      gst,
      total,
      status: 'Open',
      createdBy: currentUser?.name || 'User',
      date: new Date().toLocaleDateString('en-IN'),
    };
    setQuotations((prev) => [q, ...prev]);
    logHistory(`Created quotation ${q.number}`, q.customer);
    setNewQuoteCustomer('');
    setNewQuoteDesc('');
    setNewQuoteAmount('');
    setQuoteModalOpen(false);
    showToast(`Quotation ${q.number} saved`);
  };

  const handleConvertToOrder = (q) => {
    const order = {
      id: uid('so'),
      number: `SO-${String(orders.length + 1).padStart(3, '0')}`,
      customer: q.customer,
      total: q.total,
      status: 'Pending Approval',
      createdBy: q.createdBy || currentUser?.name || 'User',
      date: new Date().toLocaleDateString('en-IN'),
    };
    setOrders((prev) => [order, ...prev]);
    setQuotations((prev) => prev.map((x) => (x.id === q.id ? { ...x, status: 'Converted' } : x)));
    logHistory(`Converted ${q.number} to ${order.number}`, order.customer);
    showToast(`Order ${order.number} created`);
  };

  const addQuickItem = (setter, label, prefix, extra = {}) => {
    if (!quickForm.name.trim()) return;
    const item = {
      id: uid(prefix),
      name: quickForm.name.trim(),
      detail: quickForm.detail.trim(),
      value: quickForm.value.trim(),
      createdBy: currentUser?.name || 'User',
      date: new Date().toLocaleDateString('en-IN'),
      ...extra,
    };
    setter((prev) => [item, ...prev]);
    logHistory(`Added ${label}`, item.name);
    setQuickForm({ name: '', detail: '', value: '' });
    showToast(`${label} added`);
  };

  // Computed KPIs
  const totalSales = useMemo(
    () => orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0),
    [orders]
  );
  const openQuotesCount = quotations.filter((q) => q.status === 'Open').length;
  const runningOrdersCount = orders.filter((o) => o.status !== 'Delivered').length;
  const deliveredOrdersCount = orders.filter((o) => o.status === 'Delivered').length;
  const pendingApprovalCount = orders.filter((o) => o.status === 'Pending Approval').length;
  const moneyToCollect = useMemo(
    () => payments.filter((p) => p.detail === 'Receivable').reduce((s, p) => s + (Number(p.value) || 0), 0),
    [payments]
  );
  const moneyToPay = useMemo(
    () => payments.filter((p) => p.detail === 'Payable').reduce((s, p) => s + (Number(p.value) || 0), 0),
    [payments]
  );

  // ============================================================================
  // AUTH SCREEN (Sign In / Register)
  // ============================================================================
  if (!currentUser) {
    const filteredSuggestions = savedCreds.filter((c) =>
      c.userId.toLowerCase().includes(loginId.trim().toLowerCase())
    );

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white font-bold text-lg flex items-center justify-center">
              VE
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Vardhman Enterprise</h1>
              <p className="text-xs text-slate-500">Industrial Trading &amp; Procurement ERP</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl mb-5">
            <button
              onClick={() => { setAuthMode('login'); setAuthError(''); }}
              className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                authMode === 'login' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => { setAuthMode('register'); setAuthError(''); }}
              className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                authMode === 'register' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
              }`}
            >
              Register User
            </button>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {authError}
            </div>
          )}

          {authMode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="relative">
                <label className="block text-xs font-semibold text-slate-700 mb-1">User ID or Email</label>
                <input
                  type="text"
                  value={loginId}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="Enter User ID"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  required
                />
                {showSuggestions && filteredSuggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                    {filteredSuggestions.map((c) => (
                      <button
                        type="button"
                        key={c.userId}
                        onMouseDown={() => {
                          setLoginId(c.userId);
                          setLoginPassword(c.password);
                          setShowSuggestions(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 flex items-center justify-between"
                      >
                        <span className="font-semibold text-slate-800">{c.userId}</span>
                        <span className="text-slate-400">Saved</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter Password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  required
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberCred}
                    onChange={(e) => setRememberCred(e.target.checked)}
                  />
                  Save ID &amp; Password
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSignIn}
                    onChange={(e) => setAutoSignIn(e.target.checked)}
                  />
                  Auto sign in
                </label>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-colors"
              >
                Sign In
              </button>

              {savedCreds.length > 0 && (
                <div className="pt-3 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-500 mb-2 flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5" /> Saved Credentials
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {savedCreds.map((c) => (
                      <div key={c.userId} className="inline-flex items-center gap-1 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setLoginId(c.userId);
                            setLoginPassword(c.password);
                          }}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          {c.userId}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSavedCreds((prev) => prev.filter((x) => x.userId !== c.userId))}
                          className="text-slate-400 hover:text-red-500 ml-1"
                          title="Remove saved credential"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Vardhman Shah"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">User ID (Unique)</label>
                <input
                  type="text"
                  value={regUserId}
                  onChange={(e) => setRegUserId(e.target.value)}
                  placeholder="e.g. owner01"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email (can be shared)</label>
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="company@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <select
                  value={regRole}
                  onChange={(e) => setRegRole(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Create a password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-colors"
              >
                Register &amp; Sign In
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // REUSABLE LIST VIEW
  // ============================================================================
  const renderSimpleModule = (title, items, setter, label, prefix, detailPlaceholder = 'Details', valuePlaceholder = 'Value / Rate') => (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-800 mb-3">Add {label}</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder={`${label} Name`}
            value={quickForm.name}
            onChange={(e) => setQuickForm((p) => ({ ...p, name: e.target.value }))}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="text"
            placeholder={detailPlaceholder}
            value={quickForm.detail}
            onChange={(e) => setQuickForm((p) => ({ ...p, detail: e.target.value }))}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="text"
            placeholder={valuePlaceholder}
            value={quickForm.value}
            onChange={(e) => setQuickForm((p) => ({ ...p, value: e.target.value }))}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            onClick={() => addQuickItem(setter, label, prefix)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Add {label}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">{detailPlaceholder}</th>
              <th className="px-4 py-3">{valuePlaceholder}</th>
              <th className="px-4 py-3">By</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No {title.toLowerCase()} yet. Add your first entry above.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-800">{item.name}</td>
                  <td className="px-4 py-3 text-slate-600">{item.detail || '-'}</td>
                  <td className="px-4 py-3 text-slate-700">{item.value || '-'}</td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{item.createdBy || '-'}</td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{item.date || '-'}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setter((prev) => prev.filter((x) => x.id !== item.id))}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ============================================================================
  // MAIN CONTENT ROUTER
  // ============================================================================
  const renderMainContent = () => {
    switch (activeView) {
      case 'dashboard':
        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-blue-600 mb-1">Home</p>
                <h2 className="text-2xl font-bold text-slate-900">
                  Good afternoon, {currentUser.name.split(' ')[0]}
                </h2>
                <p className="text-xs text-slate-500">Business overview as on 01 Jan 2027</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setQuoteModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" /> New quotation
                </button>
                {isOwner && (
                  <>
                    <button
                      onClick={() => setActiveView('purchase_orders')}
                      className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
                    >
                      + Purchase order
                    </button>
                    <button
                      onClick={() => setActiveView('finance')}
                      className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
                    >
                      + Customer payment
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${isOwner ? 'sm:grid-cols-2 xl:grid-cols-4' : 'grid-cols-1'} gap-4`}>
              {isOwner && (
                <>
                  <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-white border border-blue-100 p-5 shadow-sm">
                    <p className="text-xs font-semibold text-slate-600">Total sales</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(totalSales)}</p>
                    <p className="text-xs text-slate-500 mt-1">{orders.length} total orders</p>
                  </div>
                  <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-white border border-emerald-100 p-5 shadow-sm">
                    <p className="text-xs font-semibold text-slate-600">Money to collect</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(moneyToCollect)}</p>
                    <p className="text-xs text-emerald-700 mt-1">Receivables</p>
                  </div>
                  <div className="rounded-2xl bg-gradient-to-br from-rose-50 to-white border border-rose-100 p-5 shadow-sm">
                    <p className="text-xs font-semibold text-slate-600">Money to pay</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(moneyToPay)}</p>
                    <p className="text-xs text-rose-700 mt-1">Payables</p>
                  </div>
                </>
              )}
              <div className="rounded-2xl bg-gradient-to-br from-violet-50 to-white border border-violet-100 p-5 shadow-sm flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-600">Orders running</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">{runningOrdersCount}</p>
                  <p className="text-xs text-slate-500 mt-1">{deliveredOrdersCount} delivered</p>
                </div>
                <div className="w-11 h-11 rounded-xl bg-violet-600 text-white flex items-center justify-center">
                  <ClipboardList className="w-5 h-5" />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900 mb-5">Where the work stands</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-center">
                {[
                  { label: 'Quotations open', count: openQuotesCount, icon: FileText, color: 'bg-blue-50 text-blue-600', view: 'quotations' },
                  { label: 'Orders running', count: runningOrdersCount, icon: ClipboardList, color: 'bg-violet-50 text-violet-600', view: 'orders' },
                  { label: 'Material to receive', count: purchaseOrders.length, icon: ShoppingCart, color: 'bg-amber-50 text-amber-600', view: 'purchase_orders' },
                  { label: 'Pending approval', count: pendingApprovalCount, icon: CheckCircle2, color: 'bg-yellow-50 text-yellow-600', view: 'orders' },
                  { label: 'To deliver', count: runningOrdersCount, icon: Truck, color: 'bg-teal-50 text-teal-600', view: 'orders' },
                  { label: 'Payments', count: payments.length, icon: Wallet, color: 'bg-emerald-50 text-emerald-600', view: 'finance' },
                ].map((step) => (
                  <button
                    key={step.label}
                    onClick={() => setActiveView(step.view)}
                    className="flex flex-col items-center p-2 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    <div className={`w-11 h-11 rounded-full flex items-center justify-center mb-2 ${step.color}`}>
                      <step.icon className="w-5 h-5" />
                    </div>
                    <span className="text-xl font-bold text-slate-900">{step.count}</span>
                    <span className="text-xs text-slate-500 mt-0.5">{step.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Needs your attention</h3>
              <div className="space-y-2">
                <button
                  onClick={() => setActiveView('orders')}
                  className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 text-sm"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-md bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center">
                      {pendingApprovalCount}
                    </span>
                    Sales orders waiting for approval
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
                <button
                  onClick={() => setActiveView('quotations')}
                  className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 text-sm"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-md bg-blue-100 text-blue-800 font-bold text-xs flex items-center justify-center">
                      {openQuotesCount}
                    </span>
                    Open quotations to send
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
                <button
                  onClick={() => setActiveView('followups')}
                  className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 text-sm"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-md bg-indigo-100 text-indigo-800 font-bold text-xs flex items-center justify-center">
                      {followups.length}
                    </span>
                    Follow-ups to do today
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              </div>
            </div>
          </div>
        );

      case 'quotations':
        return (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold text-slate-900">Quotations</h2>
              <button
                onClick={() => setQuoteModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> New quotation
              </button>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Quote #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Total (incl. 18% GST)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">By</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotations.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No quotations yet.</td></tr>
                  ) : (
                    quotations.map((q) => (
                      <tr key={q.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-blue-600">{q.number}</td>
                        <td className="px-4 py-3 font-medium">{q.customer}</td>
                        <td className="px-4 py-3 text-slate-600">{q.description}</td>
                        <td className="px-4 py-3 font-semibold">{formatINR(q.total)}</td>
                        <td className="px-4 py-3 text-xs">{q.status}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{q.createdBy}</td>
                        <td className="px-4 py-3 text-right">
                          {q.status === 'Open' && (
                            <button
                              onClick={() => handleConvertToOrder(q)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
                            >
                              Convert to Order
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );

      case 'orders':
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-slate-900">Sales Orders</h2>
            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Order #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">By</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No sales orders yet.</td></tr>
                  ) : (
                    orders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-violet-600">{o.number}</td>
                        <td className="px-4 py-3 font-medium">{o.customer}</td>
                        <td className="px-4 py-3 font-semibold">{formatINR(o.total)}</td>
                        <td className="px-4 py-3 text-xs">{o.status}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{o.createdBy}</td>
                        <td className="px-4 py-3 text-right space-x-2">
                          {isOwner && o.status === 'Pending Approval' && (
                            <button
                              onClick={() => setOrders((p) => p.map((x) => (x.id === o.id ? { ...x, status: 'Approved' } : x)))}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold"
                            >
                              Approve
                            </button>
                          )}
                          {o.status !== 'Delivered' && (
                            <button
                              onClick={() => setOrders((p) => p.map((x) => (x.id === o.id ? { ...x, status: 'Delivered' } : x)))}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold"
                            >
                              Mark Delivered
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );

      case 'leads':
        return renderSimpleModule('Leads', leads, setLeads, 'Lead', 'ld', 'Contact / Source', 'Est. Value');
      case 'customers':
        return renderSimpleModule('Customers', customers, setCustomers, 'Customer', 'cust', 'GSTIN / City', 'Phone');
      case 'followups':
        return renderSimpleModule('Follow-ups', followups, setFollowups, 'Follow-up', 'fu', 'Notes', 'Due Date');
      case 'products':
        return renderSimpleModule('Product Master', products, setProducts, 'Product', 'prd', 'SKU / HSN', 'Base Rate (INR)');
      case 'categories':
        return renderSimpleModule('Categories', categories, setCategories, 'Category', 'cat', 'Description', 'Code');
      case 'specs':
        return renderSimpleModule('Specifications', specs, setSpecs, 'Specification', 'spc', 'Grade / Standard', 'Finish / Size');
      case 'purchase_orders':
        return renderSimpleModule('Purchase Orders', purchaseOrders, setPurchaseOrders, 'PO', 'po', 'Supplier', 'Amount (INR)');
      case 'finance':
        return renderSimpleModule('Payments', payments, setPayments, 'Payment', 'pay', 'Receivable / Payable', 'Amount (INR)');
      case 'history':
        return (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">By</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">No history logs yet.</td></tr>
                ) : (
                  history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3 font-medium">{h.action}</td>
                      <td className="px-4 py-3 text-slate-600">{h.entity}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{h.by}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{h.at}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        );

      case 'users':
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-slate-900">Users &amp; Roles</h2>
            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">User ID</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-semibold">{u.name}</td>
                      <td className="px-4 py-3 text-blue-600 font-medium">{u.userId}</td>
                      <td className="px-4 py-3 text-slate-600">{u.email || '-'}</td>
                      <td className="px-4 py-3 text-xs">{u.role}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setEditingUser({ ...u })}
                          className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  // ============================================================================
  // APP SHELL
  // ============================================================================
  return (
    <div className="min-h-screen bg-slate-50 flex text-slate-900">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-200 flex-col p-4 shrink-0">
        <div className="flex items-center gap-3 px-2 mb-6">
          <div className="w-9 h-9 rounded-lg bg-slate-900 text-white font-bold flex items-center justify-center text-sm">
            VE
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 leading-tight">Vardhman Enterprise</p>
            <p className="text-[11px] text-slate-500">Industrial Trading &amp; Procurement</p>
          </div>
        </div>

        <nav className="space-y-1 flex-1 overflow-y-auto text-sm">
          <button
            onClick={() => setActiveView('dashboard')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl font-semibold ${
              activeView === 'dashboard' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" /> Dashboard
          </button>

          <div>
            <button
              onClick={() => setSalesOpen((o) => !o)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-semibold text-slate-700 hover:bg-slate-100"
            >
              <span className="flex items-center gap-3"><Briefcase className="w-4 h-4 text-blue-600" /> Sales &amp; CRM</span>
              {salesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {salesOpen && (
              <div className="pl-9 space-y-1 mt-1">
                {[
                  ['leads', 'Leads', UserPlus],
                  ['customers', 'Customers', Users],
                  ['quotations', 'Quotations', FileText],
                  ['orders', 'Sales Orders', ClipboardList],
                  ['followups', 'Follow-ups', Bell],
                ].map(([id, label, Icon]) => (
                  <button
                    key={id}
                    onClick={() => setActiveView(id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium ${
                      activeView === id ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <button
              onClick={() => setInventoryOpen((o) => !o)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-semibold text-slate-700 hover:bg-slate-100"
            >
              <span className="flex items-center gap-3"><Package className="w-4 h-4 text-blue-600" /> Products &amp; Inventory</span>
              {inventoryOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {inventoryOpen && (
              <div className="pl-9 space-y-1 mt-1">
                {[
                  ['products', 'Product Master', Package],
                  ['categories', 'Categories', Tags],
                  ['specs', 'Specifications', SlidersHorizontal],
                  ['history', 'Product History', History],
                ].map(([id, label, Icon]) => (
                  <button
                    key={id}
                    onClick={() => setActiveView(id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium ${
                      activeView === id ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {isOwner && (
            <>
              <button
                onClick={() => setActiveView('purchase_orders')}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl font-semibold ${
                  activeView === 'purchase_orders' ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ShoppingCart className="w-4 h-4 text-blue-600" /> Procurement
              </button>
              <button
                onClick={() => setActiveView('finance')}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl font-semibold ${
                  activeView === 'finance' ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Wallet className="w-4 h-4 text-blue-600" /> Finance
              </button>
              <button
                onClick={() => setActiveView('users')}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl font-semibold ${
                  activeView === 'users' ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Shield className="w-4 h-4 text-blue-600" /> Users &amp; Roles
              </button>
            </>
          )}
        </nav>
      </aside>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-10">
          <button
            onClick={() => {
              setSearchOpen(true);
              setTimeout(() => searchInputRef.current?.focus(), 50);
            }}
            className="flex-1 max-w-md flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs sm:text-sm hover:bg-slate-200/70 transition-colors"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="truncate">Search customers, products, part numbers... (Ctrl+K)</span>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden md:flex items-center gap-1.5 mr-1">
              <button
                type="button"
                onClick={() => setCloudModalOpen(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  cloudReady && cloudUser
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
                title="Click to configure multi-PC Cloud Sync"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${cloudReady && cloudUser ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                {cloudReady && cloudUser ? 'Cloud Saved' : 'Connect Cloud'}
              </button>
              <button
                onClick={handleExportBackup}
                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                title="Download JSON Backup (for Google Drive)"
              >
                <Download className="w-4 h-4" />
              </button>
              <label
                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                title="Restore JSON Backup"
              >
                <Upload className="w-4 h-4" />
                <input type="file" accept="application/json" onChange={handleImportBackup} className="hidden" />
              </label>
            </div>

            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">
                {getInitials(currentUser.name)}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-xs font-bold text-slate-800">{currentUser.name}</p>
                <p className="text-[11px] text-slate-500">{currentUser.role}</p>
              </div>
              <button
                onClick={handleLogout}
                className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 sm:p-6 flex-1">{renderMainContent()}</main>
      </div>

      {/* New Quotation Modal */}
      {quoteModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveQuotation} className="w-full max-w-md bg-white rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">New Quotation</h3>
              <button type="button" onClick={() => setQuoteModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              placeholder="Customer Name"
              value={newQuoteCustomer}
              onChange={(e) => setNewQuoteCustomer(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
              required
            />
            <input
              type="text"
              placeholder="Description (e.g. SS 304 Hex Bolts M12)"
              value={newQuoteDesc}
              onChange={(e) => setNewQuoteDesc(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
              required
            />
            <input
              type="number"
              placeholder="Base Amount (INR, before 18% GST)"
              value={newQuoteAmount}
              onChange={(e) => setNewQuoteAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
              required
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setQuoteModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
                Save Quotation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveUserEdit} className="w-full max-w-md bg-white rounded-2xl p-6 shadow-xl space-y-3.5">
            <h3 className="text-lg font-bold text-slate-900">Edit User</h3>
            <input
              type="text"
              value={editingUser.name}
              onChange={(e) => setEditingUser((u) => ({ ...u, name: e.target.value }))}
              placeholder="Full Name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              required
            />
            <input
              type="text"
              value={editingUser.userId}
              onChange={(e) => setEditingUser((u) => ({ ...u, userId: e.target.value }))}
              placeholder="User ID"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              required
            />
            <input
              type="email"
              value={editingUser.email || ''}
              onChange={(e) => setEditingUser((u) => ({ ...u, email: e.target.value }))}
              placeholder="Email"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <select
              value={editingUser.role}
              onChange={(e) => setEditingUser((u) => ({ ...u, role: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-xl border text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cloud Sync Setup Modal */}
      {cloudModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveCloudConfig} className="w-full max-w-lg bg-white rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Multi-PC Cloud Sync Setup</h3>
              <button type="button" onClick={() => setCloudModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Paste your Firebase Web App config (JSON or <code>const firebaseConfig = &#123; ... &#125;</code>) below on each PC so Owner and Sales windows stay synced in real time.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <span>
                Status: <strong>{cloudReady && cloudUser ? 'Connected & Live' : 'Not Connected'}</strong>
                {activeFirebaseConfig?.projectId ? ` (${activeFirebaseConfig.projectId})` : ''}
              </span>
              {cloudUser && (
                <button
                  type="button"
                  onClick={pushAllLocalToCloud}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                >
                  Push Local to Cloud
                </button>
              )}
            </div>
            {cloudError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-700 font-medium">
                {cloudError}
              </div>
            )}
            <textarea
              rows={7}
              value={customConfigText}
              onChange={(e) => setCustomConfigText(e.target.value)}
              placeholder='{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "appId": "..."\n}'
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-[11px] text-blue-800">
              <strong>Google Drive Backup:</strong> Use the Download Backup button in the top bar anytime to save a lifetime JSON copy into your shared Google Drive folder.
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCloudModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">
                Close
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
                Save &amp; Connect
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
