import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { motion } from 'framer-motion';
import { Plus, Filter, Search } from 'lucide-react';
import Navbar from '../components/misc/Navbar';
import Footer from '../components/misc/Footer';
import PostCard from '../components/Post/PostCard';
import { getPageCache, setPageCache } from '../utils/pageCache';

export default function Posts() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all'); // all, open, closed
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 10;

  const { role, isAuthenticated } = useSelector((state) => state.auth);

  const fetchPosts = useCallback(async () => {
    const cacheKey = `posts:${JSON.stringify({
      page,
      search: searchTerm.trim(),
      status: filterStatus,
      minBudget,
      maxBudget
    })}`;
    const cached = getPageCache(cacheKey);
    if (cached) {
      setPosts(cached.posts || []);
      setTotal(cached.total || 0);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
      if (filterStatus !== 'all') params.set('status', filterStatus);
      if (minBudget !== '') params.set('minBudget', minBudget);
      if (maxBudget !== '') params.set('maxBudget', maxBudget);
      const response = await fetch(`${import.meta.env.VITE_URL}/post/all?${params}`);
      const result = await response.json();

      if (response.ok) {
        const data = {
          posts: result.data.posts || [],
          total: result.data.total || 0
        };
        setPageCache(cacheKey, data);
        setPosts(data.posts);
        setTotal(data.total);
      } else {
        setError(result.message || 'Failed to fetch posts');
      }
    } catch (err) {
      setError(err.message || 'An error occurred');
    } finally {
      setLoading(false);
    }
  }, [page, limit, searchTerm, filterStatus, minBudget, maxBudget]);

  useEffect(() => {
    const timer = setTimeout(fetchPosts, 250);
    return () => clearTimeout(timer);
  }, [fetchPosts]);

  return (
    <>
      <Navbar />
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-800 py-20 px-4">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center mb-12"
          >
            <h1
              className="text-5xl md:text-6xl font-extrabold text-emerald-600 mb-4"
              style={{ fontFamily: "'Lemon Milk', sans-serif" }}
            >
              Browse Posts
            </h1>
            <p className="text-gray-600 dark:text-gray-300 text-lg max-w-2xl mx-auto">
              Discover needs from buyers and offer your services
            </p>
          </motion.div>

          {/* Actions Bar */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.6 }}
            className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-6 mb-8 border border-gray-100 dark:border-gray-700"
          >
            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
              {/* Search */}
              <div className="flex-1 w-full">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
                  <input
                    type="text"
                    placeholder="Search posts..."
                    value={searchTerm}
                    onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                    className="w-full pl-10 pr-4 py-3 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-600 transition-all"
                  />
                </div>
              </div>

              {/* Filter */}
              <div className="flex items-center gap-3 w-full md:w-auto">
                <Filter size={20} className="text-gray-600 dark:text-gray-300" />
                <select
                  value={filterStatus}
                  onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
                  className="px-4 py-3 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-600 transition-all"
                >
                  <option value="all">All Posts</option>
                  <option value="open">Open</option>
                  <option value="closed">Closed</option>
                </select>
                <input aria-label="Minimum budget" type="number" min="0" placeholder="Min PKR" value={minBudget} onChange={(e) => { setMinBudget(e.target.value); setPage(1); }} className="w-28 px-3 py-3 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white rounded-xl" />
                <input aria-label="Maximum budget" type="number" min="0" placeholder="Max PKR" value={maxBudget} onChange={(e) => { setMaxBudget(e.target.value); setPage(1); }} className="w-28 px-3 py-3 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white rounded-xl" />

                {/* Create Post Button (Buyers Only) */}
                {isAuthenticated && role === 'buyer' && (
                  <motion.button
                    onClick={() => navigate('/create-post')}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className="bg-gradient-to-r from-rose-600 to-rose-500 text-white font-semibold px-6 py-3 rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center gap-2 whitespace-nowrap"
                  >
                    <Plus size={20} />
                    Create Post
                  </motion.button>
                )}
              </div>
            </div>
          </motion.div>

          {/* Posts Grid */}
          {loading ? (
            <div className="text-center py-20">
              <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-emerald-600 mx-auto mb-4"></div>
              <p className="text-gray-600 dark:text-gray-300 text-lg">Loading posts...</p>
            </div>
          ) : error ? (
            <div className="text-center py-20">
              <p className="text-red-500 text-xl mb-4">{error}</p>
              <button
                onClick={fetchPosts}
                className="px-6 py-2 bg-emerald-600 text-white rounded-full hover:bg-emerald-700 transition-colors"
              >
                Try Again
              </button>
            </div>
          ) : posts.length === 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-center py-20"
            >
              <p className="text-gray-500 dark:text-gray-400 text-xl">
                {searchTerm || filterStatus !== 'all' || minBudget || maxBudget
                  ? 'No posts found matching your criteria'
                  : 'No posts available yet'}
              </p>
              {isAuthenticated && role === 'buyer' && (
                <motion.button
                  onClick={() => navigate('/create-post')}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  className="mt-6 bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-semibold px-8 py-3 rounded-full shadow-lg hover:shadow-xl transition-all"
                >
                  Create First Post
                </motion.button>
              )}
            </motion.div>
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="flex flex-col items-center"
            >
              {posts.map((post, index) => (
                <motion.div
                  key={post._id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="w-full"
                >
                  <PostCard post={post} />
                </motion.div>
              ))}
            </motion.div>
          )}
          {!loading && total > limit && (
            <div className="flex justify-center items-center gap-4 mt-8">
              <button disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="px-5 py-2 rounded-lg bg-emerald-600 text-white disabled:opacity-40">Previous</button>
              <span className="text-gray-600 dark:text-gray-300">Page {page} of {Math.ceil(total / limit)}</span>
              <button disabled={page >= Math.ceil(total / limit)} onClick={() => setPage((value) => value + 1)} className="px-5 py-2 rounded-lg bg-emerald-600 text-white disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      </div>
      <Footer />
    </>
  );
}



