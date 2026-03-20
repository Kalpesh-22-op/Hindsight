/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  BookOpen, 
  Code2, 
  History, 
  MessageSquare, 
  Play, 
  Settings, 
  TrendingUp, 
  User as UserIcon,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  BrainCircuit,
  Zap,
  LayoutDashboard,
  LogOut,
  LogIn,
  Trash2,
  Edit
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import Markdown from 'react-markdown';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar
} from 'recharts';

import { auth, db, signIn, signOut, onAuthStateChanged, User, handleFirestoreError, OperationType } from './firebase';
import { doc, getDoc, setDoc, onSnapshot, collection, query, orderBy, addDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import { Language, UserHistory, MistakeAnalysis, Problem } from './types';
import { analyzeCode, getChatResponse } from './services/geminiService';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const LANGUAGES: Language[] = [
  'Python', 'JavaScript', 'TypeScript', 'C', 'C++', 'Java', 'Go', 'Rust', 'Kotlin', 'Swift'
];

const DEFAULT_INITIAL_CODE: Record<Language, string> = {
  Python: 'def solution():\n    # Your code here\n    pass',
  JavaScript: 'function solution() {\n    // Your code here\n}',
  TypeScript: 'function solution() {\n    // Your code here\n}',
  C: 'void solution() {\n    // Your code here\n}',
  'C++': 'class Solution {\npublic:\n    void solution() {\n        // Your code here\n    }\n};',
  Java: 'class Solution {\n    public void solution() {\n        // Your code here\n    }\n}',
  Go: 'func solution() {\n    // Your code here\n}',
  Rust: 'impl Solution {\n    pub fn solution() {\n        // Your code here\n    }\n}',
  Kotlin: 'class Solution {\n    fun solution() {\n        // Your code here\n    }\n}',
  Swift: 'class Solution {\n    func solution() {\n        // Your code here\n    }\n}'
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [history, setHistory] = useState<UserHistory | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [activeTab, setActiveTab] = useState<'editor' | 'dashboard' | 'history'>('editor');
  const [selectedLanguage, setSelectedLanguage] = useState<Language>('TypeScript');
  const [selectedProblem, setSelectedProblem] = useState<Problem | null>(null);
  const [code, setCode] = useState('');
  const [analysis, setAnalysis] = useState<MistakeAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'ai', text: string }[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  
  // New/Edit Problem Form
  const [problemTitle, setProblemTitle] = useState('');
  const [problemStatement, setProblemStatement] = useState('');
  const [problemDifficulty, setProblemDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (user) {
      const userDocRef = doc(db, 'users', user.uid);
      const unsubscribe = onSnapshot(userDocRef, (docSnap) => {
        if (docSnap.exists()) {
          setHistory(docSnap.data() as UserHistory);
        } else {
          const initialHistory: UserHistory = {
            uid: user.uid,
            mistakeHistory: [],
            languagesWithProficiency: LANGUAGES.reduce((acc, lang) => ({ ...acc, [lang]: 0 }), {} as Record<Language, number>),
            behaviorData: 'New user starting their journey.',
            attemptHistory: [],
            weakTopics: []
          };
          setDoc(userDocRef, initialHistory).catch(err => handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`));
          setHistory(initialHistory);
        }
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
      });
      return unsubscribe;
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setProblems([]);
      return;
    }
    const q = query(collection(db, 'problems'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedProblems = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Problem));
      setProblems(fetchedProblems);
      if (fetchedProblems.length > 0 && !selectedProblem) {
        setSelectedProblem(fetchedProblems[0]);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'problems');
    });
    return unsubscribe;
  }, [user]);

  useEffect(() => {
    if (selectedProblem) {
      setCode(selectedProblem.initialCode[selectedLanguage] || DEFAULT_INITIAL_CODE[selectedLanguage]);
      setAnalysis(null);
      setChatMessages([]);
    }
  }, [selectedProblem, selectedLanguage]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signIn();
    } catch (error: any) {
      console.error('Sign in failed:', error);
      setAuthError(error.message || 'Failed to sign in. Please try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCreateProblem = async () => {
    if (!user || !problemTitle || !problemStatement) return;
    
    const newProblem: Omit<Problem, 'id'> = {
      title: problemTitle,
      statement: problemStatement,
      difficulty: problemDifficulty,
      initialCode: DEFAULT_INITIAL_CODE,
      createdBy: user.uid,
      createdAt: Date.now()
    };

    try {
      await addDoc(collection(db, 'problems'), newProblem);
      setIsCreateModalOpen(false);
      setProblemTitle('');
      setProblemStatement('');
      setProblemDifficulty('Beginner');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'problems');
    }
  };

  const handleEditProblem = async () => {
    if (!user || !selectedProblem || !problemTitle || !problemStatement) return;
    
    const updatedProblem: Omit<Problem, 'id'> = {
      ...selectedProblem,
      title: problemTitle,
      statement: problemStatement,
      difficulty: problemDifficulty,
    };

    try {
      await updateDoc(doc(db, 'problems', selectedProblem.id), updatedProblem);
      setIsEditModalOpen(false);
      setProblemTitle('');
      setProblemStatement('');
      setProblemDifficulty('Beginner');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `problems/${selectedProblem.id}`);
    }
  };

  const handleDeleteProblem = async (problemId: string) => {
    if (!user || !window.confirm('Are you sure you want to delete this problem?')) return;
    
    try {
      await deleteDoc(doc(db, 'problems', problemId));
      if (selectedProblem?.id === problemId) {
        setSelectedProblem(null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `problems/${problemId}`);
    }
  };

  const openEditModal = () => {
    if (!selectedProblem) return;
    setProblemTitle(selectedProblem.title);
    setProblemStatement(selectedProblem.statement);
    setProblemDifficulty(selectedProblem.difficulty);
    setIsEditModalOpen(true);
  };

  const openCreateModal = () => {
    setProblemTitle('');
    setProblemStatement('');
    setProblemDifficulty('Beginner');
    setIsCreateModalOpen(true);
  };

  const handleAnalyze = async () => {
    if (!history || !selectedProblem) return;
    setIsAnalyzing(true);
    try {
      const result = await analyzeCode(
        selectedProblem.statement,
        selectedLanguage,
        selectedProblem.difficulty,
        code,
        history
      );
      setAnalysis(result);
      
      // Update history in Firestore
      if (user) {
        const userDocRef = doc(db, 'users', user.uid);
        const newMistakes = [...history.mistakeHistory];
        if (!newMistakes.includes(result.languageSpecificIssue)) {
          newMistakes.push(result.languageSpecificIssue);
        }
        
        await setDoc(userDocRef, {
          ...history,
          mistakeHistory: newMistakes.slice(-20), // Keep last 20
          behaviorData: `Last analyzed: ${result.type} mistake in ${selectedLanguage}. Status: ${result.hindsightInsight.status}.`,
          attemptHistory: [
            ...history.attemptHistory,
            {
              problemId: selectedProblem.id,
              language: selectedLanguage,
              timestamp: Date.now(),
              success: result.efficiencyLevel === 'High',
              mistakes: [result.languageSpecificIssue]
            }
          ].slice(-50)
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSendMessage = async () => {
    if (!inputMessage.trim() || !history || !selectedProblem) return;
    
    const userMsg = inputMessage;
    setInputMessage('');
    setChatMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setIsChatLoading(true);

    try {
      const aiResponse = await getChatResponse(userMsg, {
        problemStatement: selectedProblem.statement,
        language: selectedLanguage,
        userCode: code,
        history
      });
      setChatMessages(prev => [...prev, { role: 'ai', text: aiResponse }]);
    } catch (error) {
      console.error('Chat failed:', error);
    } finally {
      setIsChatLoading(false);
    }
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Zap className="w-10 h-10 text-emerald-500 animate-pulse" />
          <p className="text-zinc-500 text-sm font-medium">Initializing Hindsight AI...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full text-center space-y-8"
        >
          <div className="flex justify-center">
            <div className="w-20 h-20 bg-emerald-500/20 rounded-3xl flex items-center justify-center border border-emerald-500/30">
              <BrainCircuit className="w-10 h-10 text-emerald-400" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight">Hindsight AI</h1>
            <p className="text-zinc-400">Your advanced coding mentor with multi-language expertise and hindsight memory.</p>
          </div>
          
          {authError && (
            <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-center gap-3 text-rose-400 text-sm">
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <p>{authError}</p>
            </div>
          )}

          <button 
            onClick={handleSignIn}
            disabled={isSigningIn}
            className="w-full py-4 bg-white text-black font-semibold rounded-2xl flex items-center justify-center gap-3 hover:bg-zinc-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSigningIn ? (
              <Zap className="w-5 h-5 animate-pulse" />
            ) : (
              <LogIn className="w-5 h-5" />
            )}
            {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#050505] text-white font-sans selection:bg-emerald-500/30">
      {/* Navigation */}
      <nav className="border-b border-white/5 bg-[#0a0a0a]/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-[1600px] mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center">
                <BrainCircuit className="w-5 h-5 text-black" />
              </div>
              <span className="font-bold text-lg tracking-tight">Hindsight</span>
            </div>
            
            <div className="hidden md:flex items-center gap-1 bg-white/5 p-1 rounded-xl">
              <NavButton 
                active={activeTab === 'editor'} 
                onClick={() => setActiveTab('editor')}
                icon={<Code2 className="w-4 h-4" />}
                label="Editor"
              />
              <NavButton 
                active={activeTab === 'dashboard'} 
                onClick={() => setActiveTab('dashboard')}
                icon={<LayoutDashboard className="w-4 h-4" />}
                label="Dashboard"
              />
              <NavButton 
                active={activeTab === 'history'} 
                onClick={() => setActiveTab('history')}
                icon={<History className="w-4 h-4" />}
                label="History"
              />
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button 
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-1.5 bg-white/5 border border-white/10 rounded-lg text-sm font-medium hover:bg-white/10 transition-all"
            >
              <Zap className="w-4 h-4 text-emerald-400" />
              Add Problem
            </button>
            <div className="flex items-center gap-3 px-3 py-1.5 bg-white/5 rounded-full border border-white/10">
              <img src={user.photoURL || ''} alt="" className="w-6 h-6 rounded-full" />
              <span className="text-sm font-medium text-zinc-300">{user.displayName}</span>
              <button onClick={signOut} className="p-1 hover:text-red-400 transition-colors">
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-[1600px] mx-auto p-6">
        <AnimatePresence mode="wait">
          {activeTab === 'editor' && (
            <motion.div 
              key="editor"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[calc(100vh-140px)]"
            >
              {/* Left Column: Problem & Editor */}
              <div className="lg:col-span-8 flex flex-col gap-6 overflow-hidden">
                {/* Problem Selector */}
                <div className="bg-[#0a0a0a] rounded-2xl border border-white/5 p-6 space-y-4">
                  {problems.length > 0 ? (
                    <>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <select 
                            value={selectedProblem?.id || ''}
                            onChange={(e) => setSelectedProblem(problems.find(p => p.id === e.target.value) || null)}
                            className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-emerald-500/50"
                          >
                            {problems.map(p => (
                              <option key={p.id} value={p.id}>{p.title}</option>
                            ))}
                          </select>
                          {selectedProblem && (
                            <div className="flex items-center gap-2">
                              <span className={cn(
                                "text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded",
                                selectedProblem.difficulty === 'Beginner' ? "bg-emerald-500/10 text-emerald-400" :
                                selectedProblem.difficulty === 'Intermediate' ? "bg-amber-500/10 text-amber-400" :
                                "bg-rose-500/10 text-rose-400"
                              )}>
                                {selectedProblem.difficulty}
                              </span>
                              {selectedProblem.createdBy === user.uid && (
                                <div className="flex items-center gap-1 ml-2">
                                  <button 
                                    onClick={openEditModal}
                                    className="p-1 hover:text-emerald-400 transition-colors"
                                    title="Edit Problem"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                  <button 
                                    onClick={() => handleDeleteProblem(selectedProblem.id)}
                                    className="p-1 hover:text-rose-400 transition-colors"
                                    title="Delete Problem"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <select 
                          value={selectedLanguage}
                          onChange={(e) => setSelectedLanguage(e.target.value as Language)}
                          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-emerald-500/50"
                        >
                          {LANGUAGES.map(lang => (
                            <option key={lang} value={lang}>{lang}</option>
                          ))}
                        </select>
                      </div>
                      <p className="text-zinc-400 text-sm leading-relaxed">
                        {selectedProblem?.statement}
                      </p>
                    </>
                  ) : (
                    <div className="text-center py-8 space-y-4">
                      <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center mx-auto">
                        <BookOpen className="w-6 h-6 text-zinc-500" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-bold">No problems yet</h3>
                        <p className="text-sm text-zinc-500">Create your first coding problem to start practicing.</p>
                      </div>
                      <button 
                        onClick={openCreateModal}
                        className="px-6 py-2 bg-emerald-500 text-black font-bold rounded-xl hover:bg-emerald-400 transition-all"
                      >
                        Create Problem
                      </button>
                    </div>
                  )}
                </div>

                {/* Editor */}
                <div className="flex-1 bg-[#0a0a0a] rounded-2xl border border-white/5 flex flex-col overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between bg-white/[0.02]">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-rose-500" />
                      <div className="w-2 h-2 rounded-full bg-amber-500" />
                      <div className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span className="ml-2 text-xs font-mono text-zinc-500">solution.{selectedLanguage.toLowerCase()}</span>
                    </div>
                    <button 
                      onClick={handleAnalyze}
                      disabled={isAnalyzing || !selectedProblem}
                      className="flex items-center gap-2 px-4 py-1.5 bg-emerald-500 text-black text-sm font-bold rounded-lg hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                    >
                      {isAnalyzing ? (
                        <Zap className="w-4 h-4 animate-pulse" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      {isAnalyzing ? "Analyzing..." : "Analyze Code"}
                    </button>
                  </div>
                  <textarea
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    disabled={!selectedProblem}
                    className="flex-1 bg-transparent p-6 font-mono text-sm resize-none outline-none text-zinc-300 leading-relaxed"
                    spellCheck={false}
                  />
                </div>
              </div>

              {/* Right Column: Mentoring & Analysis */}
              <div className="lg:col-span-4 flex flex-col gap-6 overflow-hidden">
                <div className="flex-1 bg-[#0a0a0a] rounded-2xl border border-white/5 flex flex-col overflow-hidden">
                  <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-emerald-400" />
                      <span className="font-bold text-sm">AI Mentor</span>
                    </div>
                    {analysis && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase font-bold text-zinc-500">Efficiency:</span>
                        <span className={cn(
                          "text-[10px] font-bold",
                          analysis.efficiencyLevel === 'High' ? "text-emerald-400" :
                          analysis.efficiencyLevel === 'Medium' ? "text-amber-400" : "text-rose-400"
                        )}>
                          {analysis.efficiencyLevel}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
                    {!selectedProblem ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4 opacity-50">
                        <BrainCircuit className="w-12 h-12 text-zinc-500" />
                        <p className="text-sm">Select or create a problem to start mentoring session.</p>
                      </div>
                    ) : (
                      <>
                        {/* Analysis Section */}
                        {analysis && (
                          <motion.div 
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="space-y-6"
                          >
                            <div className="p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-xl space-y-3">
                              <div className="flex items-center gap-2 text-emerald-400">
                                <BrainCircuit className="w-4 h-4" />
                                <span className="text-xs font-bold uppercase tracking-wider">Hindsight Insight</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={cn(
                                  "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                                  analysis.hindsightInsight.status === 'Improved' ? "bg-emerald-500/20 text-emerald-400" :
                                  analysis.hindsightInsight.status === 'Repeated' ? "bg-rose-500/20 text-rose-400" :
                                  "bg-white/10 text-zinc-300"
                                )}>
                                  {analysis.hindsightInsight.status}
                                </span>
                                <p className="text-xs text-zinc-400 italic">
                                  {analysis.hindsightInsight.crossLanguagePattern}
                                </p>
                              </div>
                            </div>

                            <div className="space-y-4">
                              <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Debugging Steps</h4>
                              <div className="space-y-3">
                                {analysis.debuggingSteps.map((step, i) => (
                                  <div key={i} className="flex gap-3">
                                    <span className="text-emerald-500 font-mono text-xs">{i + 1}.</span>
                                    <p className="text-sm text-zinc-300 leading-relaxed">{step}</p>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-xl">
                              <div className="flex items-center gap-2 text-amber-400 mb-2">
                                <Zap className="w-4 h-4" />
                                <span className="text-xs font-bold uppercase tracking-wider">Personalized Hint</span>
                              </div>
                              <p className="text-sm text-zinc-300 italic">"{analysis.personalizedHint}"</p>
                            </div>

                            {analysis.predictiveWarning && (
                              <div className="p-4 bg-rose-500/5 border border-rose-500/20 rounded-xl">
                                <div className="flex items-center gap-2 text-rose-400 mb-2">
                                  <AlertCircle className="w-4 h-4" />
                                  <span className="text-xs font-bold uppercase tracking-wider">Predictive Warning</span>
                                </div>
                                <p className="text-sm text-zinc-300">{analysis.predictiveWarning}</p>
                              </div>
                            )}
                          </motion.div>
                        )}

                        {/* Chat Messages */}
                        <div className="space-y-4">
                          {chatMessages.map((msg, i) => (
                            <div key={i} className={cn(
                              "flex flex-col gap-1",
                              msg.role === 'user' ? "items-end" : "items-start"
                            )}>
                              <div className={cn(
                                "max-w-[85%] px-4 py-2 rounded-2xl text-sm",
                                msg.role === 'user' 
                                  ? "bg-emerald-500 text-black font-medium rounded-tr-none" 
                                  : "bg-white/5 text-zinc-300 border border-white/10 rounded-tl-none"
                              )}>
                                <Markdown>{msg.text}</Markdown>
                              </div>
                            </div>
                          ))}
                          {isChatLoading && (
                            <div className="flex items-center gap-2 text-zinc-500 text-xs animate-pulse">
                              <BrainCircuit className="w-3 h-3" />
                              Mentor is thinking...
                            </div>
                          )}
                          <div ref={chatEndRef} />
                        </div>
                      </>
                    )}
                  </div>

                  <div className="p-4 bg-white/[0.02] border-t border-white/5">
                    <div className="relative">
                      <input 
                        type="text"
                        value={inputMessage}
                        onChange={(e) => setInputMessage(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                        disabled={!selectedProblem}
                        placeholder={selectedProblem ? "Ask a question..." : "Select a problem first"}
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-emerald-500/50 pr-12 disabled:opacity-50"
                      />
                      <button 
                        onClick={handleSendMessage}
                        disabled={!selectedProblem}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-emerald-500 hover:text-emerald-400 transition-colors disabled:opacity-50"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'dashboard' && history && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <StatCard 
                  title="Total Attempts" 
                  value={history.attemptHistory.length} 
                  icon={<History className="w-5 h-5 text-emerald-400" />}
                />
                <StatCard 
                  title="Success Rate" 
                  value={`${Math.round((history.attemptHistory.filter(a => a.success).length / (history.attemptHistory.length || 1)) * 100)}%`} 
                  icon={<CheckCircle2 className="w-5 h-5 text-emerald-400" />}
                />
                <StatCard 
                  title="Languages Mastered" 
                  value={Object.values(history.languagesWithProficiency).filter(v => v > 80).length} 
                  icon={<Zap className="w-5 h-5 text-emerald-400" />}
                />
                <StatCard 
                  title="Weak Topics" 
                  value={history.weakTopics.length} 
                  icon={<AlertCircle className="w-5 h-5 text-rose-400" />}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[#0a0a0a] rounded-2xl border border-white/5 p-6 space-y-6">
                  <h3 className="font-bold flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    Proficiency Over Time
                  </h3>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={history.attemptHistory.slice(-10).map((a, i) => ({ name: i + 1, score: a.success ? 100 : 40 }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                        <XAxis dataKey="name" stroke="#ffffff40" fontSize={12} />
                        <YAxis stroke="#ffffff40" fontSize={12} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: '#0a0a0a', border: '1px solid #ffffff10', borderRadius: '12px' }}
                          itemStyle={{ color: '#10b981' }}
                        />
                        <Line type="monotone" dataKey="score" stroke="#10b981" strokeWidth={2} dot={{ fill: '#10b981' }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-[#0a0a0a] rounded-2xl border border-white/5 p-6 space-y-6">
                  <h3 className="font-bold flex items-center gap-2">
                    <Zap className="w-4 h-4 text-emerald-400" />
                    Language Mastery
                  </h3>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart cx="50%" cy="50%" outerRadius="80%" data={Object.entries(history.languagesWithProficiency).map(([lang, val]) => ({ subject: lang, A: val }))}>
                        <PolarGrid stroke="#ffffff10" />
                        <PolarAngleAxis dataKey="subject" tick={{ fill: '#ffffff60', fontSize: 10 }} />
                        <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                        <Radar name="Proficiency" dataKey="A" stroke="#10b981" fill="#10b981" fillOpacity={0.3} />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'history' && history && (
            <motion.div 
              key="history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="bg-[#0a0a0a] rounded-2xl border border-white/5 overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-white/[0.02] border-b border-white/5">
                    <tr>
                      <th className="px-6 py-4 font-bold text-zinc-500 uppercase tracking-widest text-[10px]">Problem</th>
                      <th className="px-6 py-4 font-bold text-zinc-500 uppercase tracking-widest text-[10px]">Language</th>
                      <th className="px-6 py-4 font-bold text-zinc-500 uppercase tracking-widest text-[10px]">Status</th>
                      <th className="px-6 py-4 font-bold text-zinc-500 uppercase tracking-widest text-[10px]">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {history.attemptHistory.slice().reverse().map((attempt, i) => (
                      <tr key={i} className="hover:bg-white/[0.01] transition-colors">
                        <td className="px-6 py-4 font-medium">{problems.find(p => p.id === attempt.problemId)?.title || "Deleted Problem"}</td>
                        <td className="px-6 py-4 text-zinc-400">{attempt.language}</td>
                        <td className="px-6 py-4">
                          <span className={cn(
                            "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                            attempt.success ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
                          )}>
                            {attempt.success ? "Success" : "Failed"}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-zinc-500">{new Date(attempt.timestamp).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Create/Edit Problem Modal */}
      <AnimatePresence>
        {(isCreateModalOpen || isEditModalOpen) && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setIsCreateModalOpen(false);
                setIsEditModalOpen(false);
              }}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-xl bg-[#0a0a0a] border border-white/10 rounded-3xl p-8 space-y-6 shadow-2xl"
            >
              <div className="space-y-2">
                <h2 className="text-2xl font-bold tracking-tight">
                  {isCreateModalOpen ? "Add New Problem" : "Edit Problem"}
                </h2>
                <p className="text-sm text-zinc-500">
                  {isCreateModalOpen 
                    ? "Create a custom coding challenge for your mentoring session."
                    : "Update the details of this coding challenge."}
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Title</label>
                  <input 
                    type="text"
                    value={problemTitle}
                    onChange={(e) => setProblemTitle(e.target.value)}
                    placeholder="e.g., Binary Search Implementation"
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-emerald-500/50"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Difficulty</label>
                  <div className="flex gap-2">
                    {(['Beginner', 'Intermediate', 'Advanced'] as const).map(d => (
                      <button
                        key={d}
                        onClick={() => setProblemDifficulty(d)}
                        className={cn(
                          "flex-1 py-2 rounded-xl text-xs font-bold transition-all",
                          problemDifficulty === d 
                            ? "bg-emerald-500 text-black" 
                            : "bg-white/5 text-zinc-500 hover:bg-white/10"
                        )}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Problem Statement</label>
                  <textarea 
                    value={problemStatement}
                    onChange={(e) => setProblemStatement(e.target.value)}
                    placeholder="Describe the problem, inputs, and expected outputs..."
                    className="w-full h-32 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-emerald-500/50 resize-none"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button 
                  onClick={() => {
                    setIsCreateModalOpen(false);
                    setIsEditModalOpen(false);
                  }}
                  className="flex-1 py-3 rounded-2xl text-sm font-bold text-zinc-400 hover:bg-white/5 transition-all"
                >
                  Cancel
                </button>
                <button 
                  onClick={isCreateModalOpen ? handleCreateProblem : handleEditProblem}
                  disabled={!problemTitle || !problemStatement}
                  className="flex-1 py-3 bg-emerald-500 text-black rounded-2xl text-sm font-bold hover:bg-emerald-400 disabled:opacity-50 transition-all"
                >
                  {isCreateModalOpen ? "Create Problem" : "Save Changes"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
    </ErrorBoundary>
  );
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let errorMessage = "Something went wrong.";
      try {
        const parsed = JSON.parse(this.state.error.message);
        if (parsed.error) {
          errorMessage = `Firestore Error: ${parsed.error} (${parsed.operationType} on ${parsed.path})`;
        }
      } catch (e) {
        errorMessage = this.state.error.message || errorMessage;
      }

      return (
        <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center p-8 text-center">
          <div className="w-20 h-20 bg-rose-500/20 rounded-3xl flex items-center justify-center border border-rose-500/30 mb-8">
            <AlertCircle className="w-10 h-10 text-rose-400" />
          </div>
          <h1 className="text-3xl font-bold mb-4">Application Error</h1>
          <p className="text-zinc-400 max-w-md mb-8">{errorMessage}</p>
          <button 
            onClick={() => window.location.reload()}
            className="px-8 py-3 bg-white text-black font-bold rounded-2xl hover:bg-zinc-200 transition-all"
          >
            Reload Application
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

function NavButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all",
        active ? "bg-white/10 text-white shadow-sm" : "text-zinc-500 hover:text-zinc-300"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function StatCard({ title, value, icon }: { title: string, value: string | number, icon: React.ReactNode }) {
  return (
    <div className="bg-[#0a0a0a] rounded-2xl border border-white/5 p-6 space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">{title}</span>
        {icon}
      </div>
      <div className="text-3xl font-bold tracking-tight">{value}</div>
    </div>
  );
}
