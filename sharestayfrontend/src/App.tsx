// npm install \
// react react-dom react-router-dom \
// @mui/material @mui/icons-material 
// @emotion/react @emotion/styled \
// axios \
// react-hook-form @hookform/resolvers \
// zod \
// @fontsource/roboto \
// @react-oauth/google
// npm install firebase
// npm install --save firebase

// src/App.tsx
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { Box, CircularProgress, CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import Home from "./pages/Home";
const Login = lazy(() => import("./pages/Login"));
const Signup = lazy(() => import("./pages/Signup"));
const Profile = lazy(() => import("./pages/Profile"));
const Guide = lazy(() => import("./pages/Guide"));
const Rooms = lazy(() => import("./pages/Rooms"));
const RoomDetail = lazy(() => import("./pages/RoomDetail"));
const ListRoom = lazy(() => import("./pages/ListRoom"));
const EditRoom = lazy(() => import("./pages/EditRoom"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const LifestyleSetup = lazy(() => import("./pages/LifestyleSetup"));
const Roommates = lazy(() => import("./pages/Roommates"));
const RoommatePostDetail = lazy(() => import("./pages/RoommatePostDetail"));
const RoommatePostForm = lazy(() => import("./pages/RoommatePostForm"));
const MoveIn = lazy(() => import("./pages/MoveIn"));
const LoginSuccess = lazy(() => import("./pages/LoginSuccess"));
import ProtectedRoute from "./routes/ProtectedRoute";
const RoomMap = lazy(() => import("./pages/RoomMap"));
const SafetyRegions = lazy(() => import("./pages/SafetyRegions"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
import { AuthProvider } from "./auth/AuthContext";
import PresenceTracker from "./components/PresenceTracker";
import AiAssistant from "./components/AiAssistant";
import AiChat from "./pages/AiChat";
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const ContactBoard = lazy(() => import("./pages/ContactBoard"));
const Contact = lazy(() => import("./pages/Contact"));
const Messages = lazy(() => import("./pages/Messages"));
const About = lazy(() => import("./pages/About"));
const NotFound = lazy(() => import("./pages/NotFound"));

// 홈 외의 페이지는 처음 열 때 받는다 (첫 화면 코드 크기를 줄이기 위해)
const PageLoading = () => (
  <Box sx={{ minHeight: "60vh", display: "grid", placeItems: "center" }}>
    <CircularProgress aria-label="페이지 불러오는 중" />
  </Box>
);

const theme = createTheme({
  palette: {
    primary: {
      main: "#0c51ff",
      contrastText: "#ffffff",
    },
    secondary: {
      main: "#0c51ff",
    },
    info: {
      main: "#0c51ff",
    },
  },
  components: {
    MuiLink: {
      styleOverrides: {
        root: {
          color: "#0c51ff",
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: "none",
        },
      },
    },
  },
});

function App() {
  return (
    // 구글 OAuth와 인증 컨텍스트를 전역으로 감싸 라우터에 제공한다.
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
      <AuthProvider>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <BrowserRouter>
            <PresenceTracker />
            <AiAssistant />
            <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
            <Route path="/login-success" element={<LoginSuccess />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/guide" element={<Guide />} />
              <Route
                path="/ai"
                element={
                  <ProtectedRoute requireRoles={["ADMIN"]}>
                    <AiChat />
                  </ProtectedRoute>
                }
              />
              <Route path="/rooms" element={<Rooms />} />
              <Route path="/rooms/:roomId" element={<RoomDetail />} />
              <Route path="/RoomMap" element={<RoomMap />} />
              <Route path="/Contact" element={<ContactBoard />} />
              <Route path="/Contact/inquiry" element={<Contact />} />
              <Route path="/faq" element={<ContactBoard />} />
              <Route path="/about" element={<About />} />
              <Route
                path="/messages"
                element={
                  <ProtectedRoute>
                    <Messages />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/messages/:conversationId"
                element={
                  <ProtectedRoute>
                    <Messages />
                  </ProtectedRoute>
                }
              />
              <Route path="/safety-map" element={<SafetyRegions />} />
              <Route path="/roommates" element={<Roommates />} />
              <Route
                path="/roommates/new"
                element={
                  <ProtectedRoute>
                    <RoommatePostForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/roommates/:code/edit"
                element={
                  <ProtectedRoute>
                    <RoommatePostForm />
                  </ProtectedRoute>
                }
              />
              <Route path="/roommates/:code" element={<RoommatePostDetail />} />
              <Route
                path="/move-in/:applicationId"
                element={
                  <ProtectedRoute>
                    <MoveIn />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/list-room"
                element={
                  <ProtectedRoute requireRoles={["HOST", "ADMIN"]}>
                    <ListRoom />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/edit-room/:roomId"
                element={
                  <ProtectedRoute requireRoles={["HOST", "ADMIN"]}>
                    <EditRoom />
                  </ProtectedRoute>
                }
              />
              <Route path="/RoomMap" element={<RoomMap />} />
              {/* <Route path="/safety-map" element={<SafetyMap />} /> */}
              <Route
                path="/lifestyle"
                element={
                  <ProtectedRoute>
                    <LifestyleSetup />
                  </ProtectedRoute>
                }
              />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <Profile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requireRoles={["ADMIN"]}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
          </BrowserRouter>
        </ThemeProvider>
      </AuthProvider>
    </GoogleOAuthProvider>
  );
}

export default App;
