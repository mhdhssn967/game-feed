import React, { useState, useEffect, useCallback, useRef } from 'react';
import GameCard from './GameCard';
import { fetchFeedGames } from '../lib/authClient';
import './GameFeed.css';

// GameFeed only owns the game slots — no overlapping UI inside
const GameFeed = React.forwardRef(function GameFeed({ onProfileClick, initialGameId, userData }, ref) {
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);

  // History stack of indices in activeGames array for back-navigation support
  const [history, setHistory] = useState([0]);
  const [historyPointer, setHistoryPointer] = useState(0);
  const [initialGameSet, setInitialGameSet] = useState(false);

  const [prevGameIndex, setPrevGameIndex] = useState(null);
  const [direction, setDirection] = useState('down');
  const [animating, setAnimating] = useState(false);
  const timerRef = useRef(null);

  const refreshGames = useCallback(async () => {
    try {
      const fetchedGames = await fetchFeedGames();
      setGames(fetchedGames || []);
    } catch (err) {
      console.warn('Failed to load games from API:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch games from PostgreSQL via NestJS API
  useEffect(() => {
    refreshGames();
  }, [refreshGames]);

  const activeGames = games;

  useEffect(() => {
    if (initialGameId && activeGames.length > 0 && !initialGameSet) {
      const idx = activeGames.findIndex(g => g.id === initialGameId);
      if (idx !== -1) {
        setHistory([idx]);
        setHistoryPointer(0);
        setInitialGameSet(true);
      }
    }
  }, [initialGameId, activeGames, initialGameSet]);

  // Get current game index from history pointer safely
  const currentHistoryVal = history[historyPointer] ?? 0;
  const currentGameIndex = currentHistoryVal < activeGames.length ? currentHistoryVal : 0;

  const deckRef = useRef([]);

  // Function to pick a random next game using a 'shuffled deck' system to prevent repetition
  const getRandomNextIndex = useCallback((currIndex, total) => {
    if (total <= 1) return 0;
    
    // Refill the deck if it's empty, or if the total number of games changed
    if (deckRef.current.length === 0 || Math.max(...deckRef.current) >= total) {
      let newDeck = Array.from({ length: total }, (_, i) => i);
      // Remove the currently playing game from the new deck so we don't play it twice in a row
      newDeck = newDeck.filter(i => i !== currIndex);
      
      // Shuffle the deck (Fisher-Yates)
      for (let i = newDeck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
      }
      deckRef.current = newDeck;
    }

    return deckRef.current.pop();
  }, []);

  const goDown = useCallback(() => {
    if (animating) return;

    setDirection('down');
    setPrevGameIndex(currentGameIndex);

    if (historyPointer < history.length - 1) {
      // Moving forward in existing history
      setHistoryPointer((p) => p + 1);
    } else {
      // Generate a new random game and push to history
      const nextGameIdx = getRandomNextIndex(currentGameIndex, activeGames.length);
      setHistory((prevHist) => [...prevHist, nextGameIdx]);
      setHistoryPointer((p) => p + 1);
    }

    setAnimating(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setPrevGameIndex(null);
      setAnimating(false);
    }, 420);
  }, [animating, currentGameIndex, historyPointer, history.length, activeGames.length, getRandomNextIndex]);

  const goUp = useCallback(() => {
    if (animating || historyPointer <= 0) return;

    setDirection('up');
    setPrevGameIndex(currentGameIndex);
    setHistoryPointer((p) => p - 1);

    setAnimating(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setPrevGameIndex(null);
      setAnimating(false);
    }, 420);
  }, [animating, historyPointer, currentGameIndex]);

  const playSpecificGame = useCallback(async (gameId) => {
    let list = activeGames;
    let idx = list.findIndex(g => g.id === gameId);
    if (idx === -1) {
      try {
        const fetched = await fetchFeedGames();
        list = fetched || [];
        setGames(list);
        idx = list.findIndex(g => g.id === gameId);
      } catch (err) {
        console.warn('Failed to refresh games before playing:', err);
      }
    }
    if (idx !== -1) {
      if (idx === currentGameIndex && list === activeGames) return;
      setDirection('down');
      setPrevGameIndex(currentGameIndex);
      
      setHistory((prev) => {
         const newHist = [...prev.slice(0, historyPointer + 1), idx];
         setHistoryPointer(newHist.length - 1);
         return newHist;
      });
      
      setAnimating(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setPrevGameIndex(null);
        setAnimating(false);
      }, 420);
    }
  }, [activeGames, currentGameIndex, historyPointer]);

  // Expose nav controls to parent (App)
  React.useImperativeHandle(ref, () => ({
    goUp,
    goDown,
    playSpecificGame,
    refreshGames,
    disableUp: historyPointer === 0,
    disableDown: activeGames.length <= 1,
  }), [goUp, goDown, playSpecificGame, refreshGames, historyPointer, activeGames.length]);

  const outClass = direction === 'down' ? 'slide-out-up'    : 'slide-out-down';
  const inClass  = direction === 'down' ? 'slide-in-bottom' : 'slide-in-top';

  return (
    <div className="game-feed">
      {!loading && activeGames.length === 0 && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px', textAlign: 'center', color: '#a1a1aa', fontFamily: 'Inter, sans-serif' }}>
          <h3 style={{ color: '#fff', fontSize: '20px', margin: '0 0 8px' }}>No games yet</h3>
          <p style={{ margin: 0, fontSize: '14px', maxWidth: '280px', lineHeight: 1.5 }}>
            Add the first game from your Profile → Developer Dashboard.
          </p>
        </div>
      )}
      {animating && prevGameIndex !== null && activeGames[prevGameIndex] && (
        <div className={`feed-slot ${outClass}`} key={`out-${prevGameIndex}`}>
          <GameCard game={activeGames[prevGameIndex]} shouldLoad={false} onProfileClick={onProfileClick} userData={userData} />
        </div>
      )}
      {activeGames[currentGameIndex] && (
        <div className={`feed-slot ${animating ? inClass : ''}`} key={`in-h${historyPointer}-g${currentGameIndex}`}>
          <GameCard game={activeGames[currentGameIndex]} shouldLoad={true} onProfileClick={onProfileClick} userData={userData} />
        </div>
      )}
    </div>
  );
});

export default GameFeed;
