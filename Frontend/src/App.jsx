import {
  Login,
  Signup,
  Logout,
  ForgetPassword,
  Post,
  Product
} from './components/index.js';
import {
  LandingPage,
  Posts,
  CreatePostPage,
  Products,
  AddProductPage,
  Wishlist,
  MyProducts,
  SellerDashboard,
  BuyerDashboard,
  AdminLayout,
  AdminDashboard,
  SellerManagement,
  OrderManagement,
  UserManagement,
  ProductManagement,
  PaymentManagement,
  Analytics,
  TransactionManagement,
  NotFound
} from './pages/index.js'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import ChatBot from './components/ChatBot';
import CartPage from './pages/CartPage';
import MyOffers from './pages/MyOffers';
import ProfileSettings from './pages/ProfileSettings';
import SupportCenter from './pages/SupportCenter';
import AdminSupport from './pages/Admin/AdminSupport';

function App() {

  return (
      <Router>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forget-password" element={<ForgetPassword />} />
          <Route path="/logout" element={<Logout />} />
          
          {/* Post Routes */}
          <Route path="/posts" element={<Posts />} />
          <Route path="/post/:postId" element={<Post />} />
          <Route path="/create-post" element={<CreatePostPage />} />
          <Route path="/edit-post/:postId" element={<CreatePostPage />} />

          {/* Product Routes */}
          <Route path="/products" element={<Products />} />
          <Route path="/product/:productId" element={<Product />} />
          <Route path="/add-product" element={<AddProductPage />} />
          <Route path="/edit-product/:productId" element={<AddProductPage />} />
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/my-products" element={<MyProducts />} />
          <Route path="/seller/offers" element={<MyOffers />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/profile" element={<ProfileSettings />} />
          <Route path="/support" element={<SupportCenter />} />

          {/* Seller Dashboard Route */}
          <Route path="/seller" element={<SellerDashboard />} />

          {/* Buyer Dashboard Route */}
          <Route path="/buyer" element={<BuyerDashboard />} />

          {/* Admin Routes */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="sellers" element={<SellerManagement />} />
            <Route path="orders" element={<OrderManagement />} />
            <Route path="products" element={<ProductManagement />} />
            <Route path="payments" element={<PaymentManagement />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="transactions" element={<TransactionManagement />} />
            <Route path="support" element={<AdminSupport />} />
          </Route>

          {/* 404 Not Found - Catch all route (must be last) */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        
        {/* Floating Chatbot - Available on all pages */}
        <ChatBot />
      </Router>
  )
}

export default App



