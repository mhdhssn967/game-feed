import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Send, Trash2 } from 'lucide-react';
import { authClient, apiFetch } from '../lib/authClient';
import Swal from 'sweetalert2';
import './CommentsOverlay.css';

function CommentsOverlay({ gameId, isOpen, onClose, onCountChange }) {
  const { data: session } = authClient.useSession();
  const currentUser = session?.user || null;

  const [comments, setComments] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [newComment, setNewComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadComments = useCallback(async (offset = 0, append = false) => {
    if (!gameId) return;
    try {
      const data = await apiFetch(
        `/api/games/${encodeURIComponent(gameId)}/comments?limit=30&offset=${offset}`,
      );
      const list = data.comments || [];
      setComments((prev) => (append ? [...prev, ...list] : list));
      setHasMore(Boolean(data.hasMore));
      setNextOffset(Number(data.nextOffset || list.length));
    } catch (err) {
      console.error('Error loading comments:', err);
    }
  }, [gameId]);

  useEffect(() => {
    if (!gameId || !isOpen) return;
    loadComments(0, false);
  }, [gameId, isOpen, loadComments]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      Swal.fire({
        title: 'Login Required',
        text: 'Please login to comment.',
        icon: 'info',
        background: '#1c1c24',
        color: '#fff',
        confirmButtonColor: '#8b5cf6'
      });
      return;
    }
    if (!newComment.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const res = await apiFetch(`/api/games/${encodeURIComponent(gameId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ text: newComment }),
      });
      if (res.comment) {
        setComments((prev) => [res.comment, ...prev]);
        setNextOffset((n) => n + 1);
      } else {
        await loadComments(0, false);
      }
      if (typeof res.commentsCount === 'number' && onCountChange) {
        onCountChange(res.commentsCount);
      }
      setNewComment('');
    } catch (error) {
      console.error("Error adding comment:", error);
      Swal.fire({
        title: 'Error',
        text: 'Failed to add comment.',
        icon: 'error',
        background: '#1c1c24',
        color: '#fff',
        confirmButtonColor: '#8b5cf6'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (commentId) => {
    if (!currentUser) return;
    const result = await Swal.fire({
      title: 'Delete Comment?',
      text: "You won't be able to revert this!",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#f44336',
      cancelButtonColor: '#6c757d',
      confirmButtonText: 'Yes, delete it!',
      background: '#1c1c24',
      color: '#fff'
    });
    
    if (result.isConfirmed) {
      try {
        const res = await apiFetch(`/api/games/${encodeURIComponent(gameId)}/comments/${encodeURIComponent(commentId)}`, {
          method: 'DELETE',
        });
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        setNextOffset((n) => Math.max(0, n - 1));
        if (typeof res.commentsCount === 'number' && onCountChange) {
          onCountChange(res.commentsCount);
        }
      } catch (err) {
        console.error("Error deleting comment:", err);
        Swal.fire({
          title: 'Error',
          text: 'Failed to delete comment.',
          icon: 'error',
          background: '#1c1c24',
          color: '#fff',
          confirmButtonColor: '#8b5cf6'
        });
      }
    }
  };

  if (!document.body) return null;

  return createPortal(
    <div className={`comments-overlay ${isOpen ? 'open' : ''}`} onClick={(e) => e.stopPropagation()}>
      <div className="comments-header">
        <h3>Comments</h3>
        <button className="close-btn" onClick={onClose}><X size={20} /></button>
      </div>
      
      <div className="comments-list">
        {comments.length === 0 ? (
          <div className="no-comments">No comments yet. Be the first!</div>
        ) : (
          comments.map(comment => (
            <div key={comment.id} className="comment-item">
              <img 
                src={comment.userLogo || "https://ui-avatars.com/api/?name=" + encodeURIComponent(comment.userName || "?") + "&background=333&color=fff"} 
                alt={comment.userName} 
                className="comment-avatar" 
              />
              <div className="comment-content" style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 className="comment-user">{comment.userName || 'Anonymous'}</h4>
                  {currentUser && currentUser.id === comment.userId && (
                    <button 
                      className="comment-delete-btn" 
                      onClick={() => handleDelete(comment.id)}
                      style={{ background: 'none', border: 'none', color: '#f44336', cursor: 'pointer', padding: '4px' }}
                      title="Delete Comment"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <p className="comment-text">{comment.text}</p>
              </div>
            </div>
          ))
        )}
        {hasMore && (
          <button
            type="button"
            onClick={() => loadComments(nextOffset, true)}
            style={{ width: '100%', padding: '10px', marginTop: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', color: '#d4d4d8', cursor: 'pointer', fontSize: '13px' }}
          >
            Load more comments
          </button>
        )}
      </div>

      <form className="comment-input-area" onSubmit={handleSubmit}>
        <input 
          type="text" 
          className="comment-input" 
          placeholder="Add a comment..." 
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
        />
        <button type="submit" className="comment-submit-btn" disabled={!newComment.trim() || isSubmitting}>
          <Send size={18} />
        </button>
      </form>
    </div>,
    document.body
  );
}

export default CommentsOverlay;
