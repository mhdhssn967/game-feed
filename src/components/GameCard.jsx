import React, { useState, useEffect, useRef } from 'react';
import { Heart, MessageCircle, Bookmark, Share2, Pause } from 'lucide-react';
import { authClient, apiFetch, DEFAULT_AVATAR } from '../lib/authClient';
import Swal from 'sweetalert2';
import CommentsOverlay from './CommentsOverlay';
import './GameCard.css';

function GameCard({ game, url: fallbackUrl, shouldLoad, onProfileClick }) {
  const { data: session } = authClient.useSession();
  const currentUser = session?.user || null;

  const url = game?.link || game?.url || fallbackUrl;
  const developerName = game?.addedByName || game?.developer || 'Unknown User';
  const comments = game?.commentsCount || 0;

  const [developerLogo, setDeveloperLogo] = useState(game?.developerLogo || null);
  const [localLikesCount, setLocalLikesCount] = useState(game?.likesCount || 0);
  const [localCommentsCount, setLocalCommentsCount] = useState(game?.commentsCount || 0);
  const [isLiked, setIsLiked] = useState(false);
  const [isLiking, setIsLiking] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [isTogglingFollow, setIsTogglingFollow] = useState(false);

  useEffect(() => {
    setLocalLikesCount(game?.likesCount || 0);
    setLocalCommentsCount(game?.commentsCount || 0);
    setDeveloperLogo(game?.developerLogo || null);
  }, [game?.likesCount, game?.commentsCount, game?.developerLogo]);

  useEffect(() => {
    let isMounted = true;
    if (currentUser && game?.id) {
      const devQuery = game?.addedByUserId
        ? `?developerId=${encodeURIComponent(game.addedByUserId)}`
        : '';
      apiFetch(`/api/games/${encodeURIComponent(game.id)}/state${devQuery}`)
        .then((state) => {
          if (isMounted) {
            setIsLiked(Boolean(state.liked));
            setIsSaved(Boolean(state.saved));
            setIsFollowing(Boolean(state.isFollowing));
          }
        })
        .catch(() => {});
    } else {
      setIsLiked(false);
      setIsSaved(false);
      setIsFollowing(false);
    }
    return () => { isMounted = false; };
  }, [game?.id, game?.addedByUserId, currentUser?.id]);

  const handleFollow = async (e) => {
    e.stopPropagation();
    if (!currentUser) {
      Swal.fire({
        title: 'Login Required',
        text: 'Please login to follow creators.',
        icon: 'info',
        background: '#1c1c24',
        color: '#fff',
        confirmButtonColor: '#8b5cf6'
      });
      return;
    }
    if (!game?.addedByUserId || game.addedByUserId === currentUser.id || isTogglingFollow) return;

    setIsTogglingFollow(true);
    const prev = isFollowing;
    setIsFollowing(!prev);
    try {
      const res = await apiFetch(`/api/users/${encodeURIComponent(game.addedByUserId)}/follow`, {
        method: 'POST',
      });
      setIsFollowing(Boolean(res.isFollowing));
    } catch (err) {
      console.error('Error toggling follow:', err);
      setIsFollowing(prev);
    } finally {
      setIsTogglingFollow(false);
    }
  };

  const handleLike = async () => {
    if (!currentUser) {
      alert("Please login to like games.");
      return;
    }
    if (isLiking) return;

    setIsLiking(true);
    const previousIsLiked = isLiked;
    const previousLikesCount = localLikesCount;
    setIsLiked(!isLiked);
    setLocalLikesCount(prev => isLiked ? Math.max(0, prev - 1) : prev + 1);

    try {
      const result = await apiFetch(`/api/games/${encodeURIComponent(game.id)}/like`, {
        method: 'POST',
      });
      setIsLiked(Boolean(result.liked));
      setLocalLikesCount(Number(result.likesCount || 0));
    } catch (error) {
      console.error("Error toggling like:", error);
      setIsLiked(previousIsLiked);
      setLocalLikesCount(previousLikesCount);
    } finally {
      setIsLiking(false);
    }
  };

  const handleSave = async () => {
    if (!currentUser) {
      Swal.fire({
        title: 'Login Required',
        text: 'Please login to save games.',
        icon: 'info',
        background: '#1c1c24',
        color: '#fff',
        confirmButtonColor: '#8b5cf6'
      });
      return;
    }
    if (isSaving) return;
    setIsSaving(true);
    const prevSaved = isSaved;
    setIsSaved(!isSaved);

    try {
      const result = await apiFetch(`/api/games/${encodeURIComponent(game.id)}/save`, {
        method: 'POST',
      });
      setIsSaved(Boolean(result.saved));
    } catch (e) {
      setIsSaved(prevSaved);
      console.error(e);
      Swal.fire({
        title: 'Error',
        text: 'Failed to save game.',
        icon: 'error',
        background: '#1c1c24',
        color: '#fff',
        confirmButtonColor: '#8b5cf6'
      });
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (currentUser && game?.addedByUserId === currentUser.id && currentUser.image) {
      setDeveloperLogo(currentUser.image);
    }
  }, [game?.addedByUserId, currentUser?.id, currentUser?.image]);



  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?game=${game.id}`;
    
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Play ${game.title} on GameFaktory!`,
          text: `Check out this awesome game I found: ${game.title}`,
          url: shareUrl
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        Swal.fire({
          title: 'Link Copied!',
          text: 'The game link has been copied to your clipboard.',
          icon: 'success',
          timer: 2000,
          showConfirmButton: false,
          background: '#1c1c24',
          color: '#fff',
          toast: true,
          position: 'bottom-end'
        });
      }
    } catch (e) {
      console.log('Share failed or was cancelled', e);
    }
  };

  const handleDevClick = (e) => {
    e.stopPropagation();
    if (onProfileClick) {
      onProfileClick({
        id: game?.addedByUserId || game?.id || 'unknown',
        name: developerName,
        logo: developerLogo
      }, true);
    }
  };

  return (
    <div className="game-card">
      {shouldLoad ? (
        <iframe
          src={url}
          className={game?.isExclusive ? 'game-iframe exclusive-iframe' : 'game-iframe'}
          title={url}
          sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock"
          allow="fullscreen 'none'; autoplay; gyroscope; accelerometer; encrypted-media"
          loading="lazy"
          style={game?.isExclusive && isPaused ? { display: 'none' } : {}}
        />
      ) : (
        <div className="game-placeholder" />
      )}

      {/* ── Exclusive Mode Overlays ── */}
      {game?.isExclusive && (
        <>
          <style>{`
            .nav-arrows, .top-navbar { opacity: 0 !important; pointer-events: none !important; }
          `}</style>
          <button 
            className="exclusive-pause-btn"
          onClick={() => setIsPaused(true)}
          style={{ position: 'absolute', top: '20px', right: '20px', zIndex: 100000, background: 'rgba(0,0,0,0.5)', border: 'none', borderRadius: '50%', padding: '10px', color: 'white', cursor: 'pointer' }}
        >
          <Pause size={24} />
        </button>
        </>
      )}

      {game?.isExclusive && isPaused && (
        <div className="exclusive-pause-menu" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 100001, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
          <h2 style={{ color: '#fff', fontSize: '32px', marginBottom: '20px', fontFamily: 'Outfit, sans-serif' }}>PAUSED</h2>
          <button 
            onClick={() => setIsPaused(false)}
            style={{ background: '#8b5cf6', color: '#fff', border: 'none', padding: '15px 40px', borderRadius: '30px', fontSize: '18px', fontWeight: 'bold', cursor: 'pointer' }}
          >
            RESUME
          </button>
          <button 
            onClick={() => {
              setIsPaused(false);
              document.getElementById('nav-down-btn')?.click();
            }}
            style={{ background: 'transparent', color: '#fff', border: '2px solid #fff', padding: '15px 40px', borderRadius: '30px', fontSize: '18px', fontWeight: 'bold', cursor: 'pointer' }}
          >
            QUIT
          </button>
        </div>
      )}

      {/* ── Top Bar (User Info) ── */}
      {!game?.isExclusive && (
        <div className="game-top-bar visible">
          <div className="dev-info-compact" onClick={handleDevClick} style={{ cursor: 'pointer' }}>
            <div className="dev-profile-pic-small" style={{ overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#2a224a', color: '#a78bfa' }}>
              <img src={developerLogo || DEFAULT_AVATAR} alt={developerName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <span className="dev-name-small">{developerName}</span>
          </div>
          {game?.addedByUserId && (!currentUser || game.addedByUserId !== currentUser.id) && (
            <button
              className="follow-btn-small"
              onClick={handleFollow}
              disabled={isTogglingFollow}
              style={isFollowing ? { background: 'rgba(255, 255, 255, 0.16)', borderColor: 'rgba(255, 255, 255, 0.3)' } : undefined}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
        </div>
      )}

      {/* ── Overlay UI (Engagement Actions) ── */}
      {!game?.isExclusive && (
        <div className="game-overlay visible">
          <div className="action-buttons-col">
            <button className="action-btn" onClick={handleLike}>
              <Heart className="action-icon" size={28} color={isLiked ? "#ff4040" : "#fff"} fill={isLiked ? "#ff4040" : "none"} />
              <span className="action-text">{localLikesCount}</span>
            </button>
            <button className="action-btn" onClick={() => setShowComments(true)}>
              <MessageCircle className="action-icon" size={28} color="#fff" />
              <span className="action-text">{localCommentsCount}</span>
            </button>
            <button className="action-btn" onClick={handleSave}>
              <Bookmark className="action-icon" size={28} color={isSaved ? "#facc15" : "#fff"} fill={isSaved ? "#facc15" : "none"} />
              <span className="action-text">Save</span>
            </button>
            <button className="action-btn" onClick={handleShare}>
              <Share2 className="action-icon" size={28} color="#fff" />
              <span className="action-text">Share</span>
            </button>
          </div>
        </div>
      )}

      <CommentsOverlay 
        gameId={game?.id} 
        isOpen={showComments} 
        onClose={() => setShowComments(false)}
        onCountChange={(count) => setLocalCommentsCount(count)}
      />
    </div>
  );
}

export default GameCard;
