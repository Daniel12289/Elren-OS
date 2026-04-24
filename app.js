// ===== FIREBASE CONFIGURATION =====
const firebaseConfig = {
  apiKey: "AIzaSyBHnae2lJXPoaGwD3yC4f0AOTo0osOE00w",
  authDomain: "power-81d5e.firebaseapp.com",
  databaseURL: "https://power-81d5e-default-rtdb.firebaseio.com",
  projectId: "power-81d5e",
  storageBucket: "power-81d5e.firebasestorage.app",
  messagingSenderId: "1012873005832",
  appId: "1:1012873005832:web:596e4fc5232f84d6f93abd"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const database = firebase.database();
const auth = firebase.auth();

// ===== CONSTANTS =====
const DB_USAGE_PATH = '/usage/token_usage_v2';
const DB_HISTORY_PATH = '/history';
const DAILY_TOKEN_LIMIT = 2000;

// ===== STATE VARIABLES =====
let apiKey = null;
let todayTokensUsed = 0;
let currentDate = new Date().toISOString().slice(0, 10);
let currentUser = null;
let conversationHistory = [];
let lastAssistantReply = "";
let isSignup = false;

// ===== DOM ELEMENTS =====
const welcomeScreen = document.getElementById('welcomeScreen');
const authScreen = document.getElementById('authScreen');
const mainApp = document.getElementById('mainApp');
const messagesArea = document.getElementById('messagesArea');
const chatEmpty = document.getElementById('chatEmpty');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const tokenMini = document.getElementById('tokenMini');
const tokenFooter = document.getElementById('tokenFooter');
const sidebarHistory = document.getElementById('sidebarHistory');
const voiceOverlay = document.getElementById('voiceOverlay');
const coreOrb = document.getElementById('coreOrb');
const voiceStatus = document.getElementById('voiceStatus');

// ===== AUTH FUNCTIONS =====
function showAuthError(msg) {
  const el = document.getElementById('authError');
  el.innerText = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 4000);
}

function toggleAuthMode() {
  isSignup = !isSignup;
  document.getElementById('loginForm').style.display = isSignup ? 'none' : 'block';
  document.getElementById('signupForm').style.display = isSignup ? 'block' : 'none';
  document.getElementById('authTitle').innerText = isSignup ? 'Create Account' : 'Welcome back';
  document.getElementById('toggleAuthMode').innerText = isSignup ? 'Login instead' : 'Create an account';
}

async function handleLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const pass = document.getElementById('loginPassword').value;
  if (!email || !pass) return showAuthError('Fill all fields');
  try {
    await auth.signInWithEmailAndPassword(email, pass);
  } catch (e) {
    showAuthError(e.message);
  }
}

async function handleSignup() {
  const name = document.getElementById('signupName').value.trim();
  const email = document.getElementById('signupEmail').value.trim();
  const pass = document.getElementById('signupPassword').value;
  const confirm = document.getElementById('signupConfirm').value;
  
  if (!name || !email || !pass) return showAuthError('All fields required');
  if (pass !== confirm) return showAuthError('Passwords do not match');
  
  try {
    const cred = await auth.createUserWithEmailAndPassword(email, pass);
    await cred.user.updateProfile({ displayName: name });
  } catch (e) {
    showAuthError(e.message);
  }
}

// ===== TOKEN MANAGEMENT =====
async function loadDailyTokens() {
  try {
    const snap = await database.ref(DB_USAGE_PATH).once('value');
    const data = snap.val();
    if (data && data.date === currentDate) {
      todayTokensUsed = data.tokensUsed || 0;
    } else {
      todayTokensUsed = 0;
      await database.ref(DB_USAGE_PATH).set({ date: currentDate, tokensUsed: 0 });
    }
    updateTokenUI();
  } catch (e) {
    todayTokensUsed = 0;
    updateTokenUI();
  }
}

function updateTokenUI() {
  const remaining = DAILY_TOKEN_LIMIT - todayTokensUsed;
  tokenMini.innerText = remaining;
  tokenFooter.innerText = `${remaining} tokens remaining`;
  
  if (remaining <= 0) {
    tokenMini.style.color = '#ff3366';
  } else if (remaining <= 200) {
    tokenMini.style.color = '#ffaa00';
  } else {
    tokenMini.style.color = 'var(--neon-cyan)';
  }
}

async function addTokens(est) {
  todayTokensUsed += est;
  await database.ref(DB_USAGE_PATH).set({ date: currentDate, tokensUsed: todayTokensUsed });
  updateTokenUI();
}

function estimateTokens(text) {
  return Math.ceil(text.split(/\s+/).length * 1.3) + 5;
}

// ===== API KEY MANAGEMENT =====
database.ref('/api_keys/aiKey').on('value', snap => {
  const val = snap.val();
  apiKey = (val && val.startsWith('gsk_')) ? val : null;
});

// ===== CHAT FUNCTIONS =====
async function callGroqAPI(msg) {
  if (!apiKey) throw new Error('API key missing');
  if (todayTokensUsed >= DAILY_TOKEN_LIMIT) throw new Error('LIMIT_EXCEEDED');

  const messages = [
    {
      role: "system",
      content: "You are ELren, a neon galaxy AI with voice capabilities. Keep replies under 150 tokens, engaging and helpful."
    },
    ...conversationHistory.slice(-6),
    { role: "user", content: msg.slice(0, 300) }
  ];

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      messages,
      model: "llama-3.3-70b-versatile",
      temperature: 0.6,
      max_tokens: 180
    })
  });

  if (!res.ok) throw new Error('API error');
  
  const data = await res.json();
  let reply = data.choices[0].message.content;
  
  await addTokens(estimateTokens(msg) + estimateTokens(reply));
  
  conversationHistory.push(
    { role: 'user', content: msg },
    { role: 'assistant', content: reply }
  );
  
  return reply;
}

function addMessage(role, text) {
  chatEmpty.style.display = 'none';
  messagesArea.style.display = 'block';
  
  const div = document.createElement('div');
  div.className = `message ${role}`;
  div.innerHTML = `<div class="message-bubble">${text.replace(/\n/g, '<br>')}</div>`;
  messagesArea.appendChild(div);
  
  document.getElementById('chatContainer').scrollTop = document.getElementById('chatContainer').scrollHeight;
  return div;
}

function addTyping() {
  const div = document.createElement('div');
  div.className = 'message assistant';
  div.id = 'typingMsg';
  div.innerHTML = `<div class="message-bubble"><div class="typing-indicator"><span></span><span></span><span></span></div></div>`;
  messagesArea.appendChild(div);
  document.getElementById('chatContainer').scrollTop = document.getElementById('chatContainer').scrollHeight;
}

function removeTyping() {
  const el = document.getElementById('typingMsg');
  if (el) el.remove();
}

async function sendMessage(text) {
  if (!text.trim() || todayTokensUsed >= DAILY_TOKEN_LIMIT) return;
  
  chatInput.value = '';
  chatInput.style.height = 'auto';
  
  addMessage('user', text);
  addTyping();
  sendBtn.disabled = true;
  
  try {
    const reply = await callGroqAPI(text);
    removeTyping();
    addMessage('assistant', reply);
    lastAssistantReply = reply;
    
    // Save to history and speak the response
    await saveToHistory(text, reply);
    speakText(reply);
  } catch (e) {
    removeTyping();
    if (e.message.includes('LIMIT_EXCEEDED')) {
      addMessage('assistant', 'Daily token limit reached. Your budget resets tomorrow.');
    } else if (e.message.includes('API key missing')) {
      addMessage('assistant', 'API configuration error. Please contact support.');
    } else {
      addMessage('assistant', 'Neon error, try again.');
    }
  } finally {
    sendBtn.disabled = false;
  }
}

// ===== SPEECH SYNTHESIS (Talking AI) =====
function speakText(text) {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.pitch = 1.0;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  }
}

// ===== VOICE RECOGNITION WITH GALAXY ORB =====
let recognition = null;

if ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-US';

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    coreOrb.classList.remove('listening');
    coreOrb.classList.add('thinking');
    coreOrb.innerHTML = '🧠';
    voiceStatus.innerText = 'ELren is thinking...';
    voiceStatus.style.color = 'var(--neon-magenta)';

    setTimeout(() => {
      closeVoiceOverlay();
      sendMessage(transcript);
    }, 800);
  };

  recognition.onerror = (event) => {
    coreOrb.classList.remove('listening', 'thinking');
    coreOrb.innerHTML = '🎤';
    voiceStatus.innerText = "Didn't catch that. Try again.";
    voiceStatus.style.color = '#ff3366';
  };

  recognition.onend = () => {
    if (voiceOverlay.classList.contains('active') && !coreOrb.classList.contains('thinking')) {
      coreOrb.classList.remove('listening');
      coreOrb.innerHTML = '🎤';
    }
  };
}

function openVoiceOverlay() {
  voiceOverlay.classList.add('active');
  coreOrb.classList.remove('listening', 'thinking');
  coreOrb.innerHTML = '🎤';
  voiceStatus.innerText = 'Tap the orb or Start Listening';
  voiceStatus.style.color = 'var(--neon-cyan)';
}

function closeVoiceOverlay() {
  if (recognition && recognition.running) {
    recognition.stop();
  }
  voiceOverlay.classList.remove('active');
  coreOrb.classList.remove('listening', 'thinking');
  coreOrb.innerHTML = '🎤';
}

function startVoiceRecognition() {
  if (!recognition) {
    voiceStatus.innerText = 'Voice not supported in this browser';
    voiceStatus.style.color = '#ff3366';
    return;
  }
  
  if (todayTokensUsed >= DAILY_TOKEN_LIMIT) {
    voiceStatus.innerText = 'Daily token limit reached';
    voiceStatus.style.color = '#ff3366';
    return;
  }

  try {
    recognition.start();
    coreOrb.classList.add('listening');
    coreOrb.classList.remove('thinking');
    coreOrb.innerHTML = '🎙️';
    voiceStatus.innerText = 'Listening... Speak now';
    voiceStatus.style.color = '#ffaa00';
  } catch (e) {
    voiceStatus.innerText = 'Error starting voice. Try again.';
    voiceStatus.style.color = '#ff3366';
  }
}

// ===== HISTORY MANAGEMENT =====
async function loadHistory() {
  if (!currentUser) return;
  
  const snap = await database.ref(`${DB_HISTORY_PATH}/${currentUser.uid}`).limitToLast(20).once('value');
  const data = snap.val() || {};
  const items = Object.entries(data).reverse();
  
  sidebarHistory.innerHTML = items.length ? '' : '<div style="color:var(--text-dim);padding:20px;">No history</div>';
  
  items.forEach(([key, val]) => {
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerText = (val.query || '').slice(0, 30);
    div.addEventListener('click', () => sendMessage(val.query));
    sidebarHistory.appendChild(div);
  });
}

async function saveToHistory(query, reply) {
  if (!currentUser) return;
  
  await database.ref(`${DB_HISTORY_PATH}/${currentUser.uid}`).push({
    query,
    reply,
    time: new Date().toISOString()
  });
  
  // Reload history to update sidebar
  await loadHistory();
}

// ===== EVENT LISTENERS =====
document.addEventListener('DOMContentLoaded', () => {
  // Welcome screen
  document.getElementById('welcomeBtn').addEventListener('click', () => {
    welcomeScreen.classList.add('hidden');
    setTimeout(() => {
      welcomeScreen.style.display = 'none';
      authScreen.classList.add('active');
    }, 600);
  });

  // Auth toggle
  document.getElementById('toggleAuthMode').addEventListener('click', toggleAuthMode);

  // Login
  document.getElementById('loginBtn').addEventListener('click', handleLogin);
  document.getElementById('loginPassword').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleLogin();
  });

  // Signup
  document.getElementById('signupBtn').addEventListener('click', handleSignup);
  document.getElementById('signupConfirm').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleSignup();
  });

  // Auth state observer
  auth.onAuthStateChanged(async (user) => {
    if (user) {
      currentUser = user;
      authScreen.classList.remove('active');
      mainApp.style.display = 'flex';
      
      document.getElementById('userName').innerText = user.displayName || user.email.split('@')[0];
      document.getElementById('userEmail').innerText = user.email;
      document.getElementById('userAvatar').innerText = (user.displayName || user.email)[0].toUpperCase();
      document.getElementById('mobileToggle').style.display = window.innerWidth <= 768 ? 'flex' : 'none';
      
      await loadDailyTokens();
      await loadHistory();
    } else {
      currentUser = null;
      mainApp.style.display = 'none';
      authScreen.classList.add('active');
    }
  });

  // Chat input
  document.getElementById('sendBtn').addEventListener('click', () => sendMessage(chatInput.value));
  
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(chatInput.value);
    }
  });

  chatInput.addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 150) + 'px';
  });

  // New chat
  document.getElementById('newChatBtn').addEventListener('click', () => {
    messagesArea.innerHTML = '';
    conversationHistory = [];
    chatEmpty.style.display = 'flex';
    messagesArea.style.display = 'none';
  });

  // Voice overlay
  document.getElementById('voiceBtn').addEventListener('click', openVoiceOverlay);
  document.getElementById('voiceCloseBtn').addEventListener('click', closeVoiceOverlay);
  document.getElementById('voiceStartBtn').addEventListener('click', startVoiceRecognition);
  
  // Tap on core orb to start listening
  document.getElementById('coreOrb').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!coreOrb.classList.contains('listening') && !coreOrb.classList.contains('thinking')) {
      startVoiceRecognition();
    }
  });

  // Tap on overlay background to start listening
  voiceOverlay.addEventListener('click', (e) => {
    if (e.target === voiceOverlay && !coreOrb.classList.contains('listening') && !coreOrb.classList.contains('thinking')) {
      startVoiceRecognition();
    }
  });

  // Mobile sidebar toggle
  document.getElementById('mobileToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });

  // Example cards
  document.querySelectorAll('.example-card').forEach(c => {
    c.addEventListener('click', () => sendMessage(c.dataset.example));
  });

  // User menu (sign out)
  document.getElementById('userMenu').addEventListener('click', () => {
    if (currentUser && confirm('Sign out?')) {
      auth.signOut();
    }
  });

  // Window resize handler
  window.addEventListener('resize', () => {
    document.getElementById('mobileToggle').style.display = window.innerWidth <= 768 && currentUser ? 'flex' : 'none';
    if (window.innerWidth > 768) {
      document.getElementById('sidebar').classList.remove('open');
    }
  });
});

// Initial token load
loadDailyTokens();