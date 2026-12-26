import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { auth } from "../firebase";
import { api } from "../utils/api";

interface BackendProfile {
  id: string;
  firebaseUid: string;
  email: string;
  name: string;
  role: "student" | "admin";
  department: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AuthContextType {
  firebaseUser: User | null;
  profile: BackendProfile | null;
  loading: boolean;
  error: string | null;
  emailVerified: boolean;
  logout: () => Promise<void>;
  /** Check again whether the email is verified, and finish signing in if so. */
  refreshUser: () => Promise<boolean>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<BackendProfile | null>(null);
  // Firebase updates the user object in place, so React needs its own copy of this.
  const [emailVerified, setEmailVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = async () => {
    try {
      setError(null);
      const data = await api.getMe();
      setProfile(data.data);
    } catch (err: any) {
      setError(err.message);
      setProfile(null);
    }
  };

  /** Create the profile on first sign-in, then load it. */
  const loadAccount = async () => {
    try {
      await api.syncUser();
      await fetchProfile();
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      if (user?.emailVerified) {
        await loadAccount();
      } else {
        // Not until the email is verified: by then the sign-up form has also set the name.
        setProfile(null);
        setError(null);
      }
      setLoading(false);
    });
    return unsubscribe;
    // Subscribe once; the functions used only call state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const refreshUser = async () => {
    const user = auth.currentUser;
    await user?.reload();
    if (!user?.emailVerified) return false;
    // The current token still says unverified.
    await user.getIdToken(true);
    await loadAccount();
    setEmailVerified(true);
    return true;
  };

  const refreshProfile = async () => {
    await fetchProfile();
  };

  return (
    <AuthContext.Provider value={{ firebaseUser, profile, emailVerified, loading, error, logout, refreshUser, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
