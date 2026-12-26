import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StudentLayout } from '../../components/layout';
import { Card, Button, Input } from '../../components/ui';
import { Mail, Bell, User, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'react-toastify';
import { CalendarCard } from './CalendarCard';

export function Settings() {
  const navigate = useNavigate();
  const { profile, firebaseUser, logout } = useAuth();
  const [emailNotifications, setEmailNotifications] = useState(true);

  const handleLogout = async () => {
    try {
      await logout();
      toast.success('Logged out successfully');
      navigate('/login');
    } catch (error) {
      toast.error('Failed to logout');
    }
  };

  return (
    <StudentLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="font-headline-lg text-on-surface">Settings</h1>
          <p className="text-body-md text-on-surface-variant">
            Manage your account and preferences
          </p>
        </div>

        {/* Profile Section */}
        <Card>
          <div className="flex items-center gap-4 mb-6">
            <User size={24} className="text-primary" />
            <h2 className="font-headline-md text-on-surface">Profile</h2>
          </div>
          
          <div className="space-y-4">
            <Input
              label="Full Name"
              value={profile?.name || ''}
              disabled
            />
            <Input
              label="Email"
              value={firebaseUser?.email || ''}
              disabled
              icon={<Mail size={18} />}
            />
            <Input
              label="Role"
              value={profile?.role || 'student'}
              disabled
              className="capitalize"
            />
          </div>
        </Card>

        <CalendarCard />

        {/* Notifications */}
        <Card>
          <div className="flex items-center gap-4 mb-6">
            <Bell size={24} className="text-primary" />
            <h2 className="font-headline-md text-on-surface">Notifications</h2>
          </div>

          <div className="space-y-4">
            <label className="flex items-center justify-between p-4 bg-surface-container-low rounded-xl cursor-pointer">
              <div>
                <h3 className="font-label-md font-bold text-on-surface">Email Notifications</h3>
                <p className="text-body-sm text-on-surface-variant">
                  Receive updates about extraction failures and weak topics
                </p>
              </div>
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(e) => setEmailNotifications(e.target.checked)}
                className="w-5 h-5 rounded border-outline-variant text-primary focus:ring-primary"
              />
            </label>
          </div>
        </Card>

        {/* Account Actions */}
        <Card>
          <h2 className="font-headline-md text-on-surface mb-6">Account Actions</h2>
          
          <div className="space-y-3">
            <Button variant="outline" onClick={handleLogout} fullWidth>
              <LogOut size={18} />
              Sign Out
            </Button>
          </div>
        </Card>
      </div>
    </StudentLayout>
  );
}
