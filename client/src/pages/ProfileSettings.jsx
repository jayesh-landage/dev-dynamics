import { ArrowLeft, KeyRound, LogOut, Palette, ShieldAlert, Trash2, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { Navbar } from '../components/layout/Navbar.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { userService } from '../services/user.service.js';
import { useAuthStore } from '../store/authStore.js';

const CURSOR_PALETTE = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f43f5e',
  '#f97316',
  '#eab308',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#14b8a6',
];

export function ProfileSettings() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const deleteAccount = useAuthStore((state) => state.deleteAccount);

  const [name, setName] = useState(user?.name || '');
  const [color, setColor] = useState(user?.color || '#6366f1');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const [isLoggingOutOthers, setIsLoggingOutOthers] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteEmailInput, setDeleteEmailInput] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    document.title = 'Account Settings — DevDynamics';
  }, []);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setColor(user.color || '#6366f1');
    }
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      toast.error('Name must be between 2 and 50 characters');
      return;
    }
    setIsSavingProfile(true);
    try {
      const updated = await userService.updateProfile({ name: trimmed, color });
      setUser(updated);
      toast.success('Profile updated');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match');
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      toast.error('New password must be at least 8 characters with 1 letter and 1 number');
      return;
    }
    setIsChangingPassword(true);
    try {
      await userService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated. Other devices have been signed out.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to change password');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleLogoutOthers = async () => {
    setIsLoggingOutOthers(true);
    try {
      await userService.logoutOtherSessions();
      toast.success('Signed out of all other devices');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to sign out other devices');
    } finally {
      setIsLoggingOutOthers(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e?.preventDefault();
    if (!user?.email) return;
    if (deleteEmailInput.trim().toLowerCase() !== user.email.toLowerCase()) {
      setDeleteError('Email confirmation does not match your account email');
      return;
    }
    if (!deletePassword) {
      setDeleteError('Please enter your password to confirm account deletion');
      return;
    }
    setDeleteError('');
    setIsDeleting(true);
    try {
      await deleteAccount(user.email, deletePassword);
      toast.success('Your account has been permanently deleted');
      navigate('/');
    } catch (error) {
      const msg = error.response?.data?.message || 'Failed to delete account';
      setDeleteError(msg);
      toast.error(msg);
      setIsDeleting(false);
    }
  };

  const closeDeleteModal = () => {
    if (isDeleting) return;
    setDeleteDialogOpen(false);
    setDeleteEmailInput('');
    setDeletePassword('');
    setDeleteError('');
  };

  return (
    <div className="min-h-screen bg-app-bg text-content  ">
      <Navbar />

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-content-muted transition-colors hover:text-content  "
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </Link>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-content">
              Account Settings
            </h1>
            <p className="mt-1 text-sm text-content-muted">
              Manage your profile, cursor appearance, and account security.
            </p>
          </div>
          <Avatar name={name || user?.name} color={color} size="lg" />
        </div>

        <div className="space-y-6">
          {/* Profile & Cursor Color */}
          <Card className="border-border-default bg-surface p-6  ">
            <div className="mb-4 flex items-center gap-2">
              <User className="h-4 w-4 text-indigo-500" aria-hidden="true" />
              <h2 className="text-base font-semibold text-content">
                Profile &amp; Cursor Color
              </h2>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <Input
                label="Display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />

              <div>
                <label className="mb-2 flex items-center gap-1.5 text-sm font-medium text-content-muted ">
                  <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Collaborator cursor color</span>
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {CURSOR_PALETTE.map((hex) => {
                    const selected = color.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setColor(hex)}
                        aria-label={`Select color ${hex}`}
                        aria-pressed={selected}
                        style={{ backgroundColor: hex }}
                        className={`h-8 w-8 rounded-full transition-transform ${
                          selected
                            ? 'scale-110 ring-2 ring-zinc-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-zinc-900'
                            : 'hover:scale-105'
                        }`}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    aria-label="Custom cursor color"
                    className="h-8 w-10 cursor-pointer rounded border border-border-strong bg-transparent p-0.5 "
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" isLoading={isSavingProfile}>
                  Save changes
                </Button>
              </div>
            </form>
          </Card>

          {/* Change Password */}
          <Card className="border-border-default bg-surface p-6  ">
            <div className="mb-4 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-indigo-500" aria-hidden="true" />
              <h2 className="text-base font-semibold text-content">
                Change Password
              </h2>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-4">
              <Input
                label="Current password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="New password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <Input
                  label="Confirm new password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <div className="flex justify-end pt-2">
                <Button type="submit" variant="secondary" isLoading={isChangingPassword}>
                  Update password
                </Button>
              </div>
            </form>
          </Card>

          {/* Active Sessions */}
          <Card className="border-border-default bg-surface p-6  ">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-content">
                  Other Active Sessions
                </h2>
                <p className="mt-1 text-sm text-content-muted">
                  Revoke refresh tokens on all other browsers or devices while staying signed in
                  here.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={handleLogoutOthers}
                isLoading={isLoggingOutOthers}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out other devices</span>
              </Button>
            </div>
          </Card>

          {/* Danger Zone */}
          <Card className="border-rose-500/30 bg-rose-500/5 p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <h2 className="text-base font-semibold">Delete Account</h2>
                </div>
                <p className="mt-1 text-sm text-content-muted">
                  Permanently delete your account, your owned rooms, and remove your personal data.
                </p>
              </div>
              <Button
                type="button"
                variant="danger"
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete account</span>
              </Button>
            </div>
          </Card>
        </div>
      </main>

      <Modal
        isOpen={deleteDialogOpen}
        onClose={closeDeleteModal}
        title="Delete your account?"
        description="This action is permanent. All rooms you own and your account data will be deleted."
        size="sm"
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          <Input
            label={`Type "${user?.email || ''}" to confirm`}
            type="email"
            value={deleteEmailInput}
            onChange={(e) => {
              setDeleteEmailInput(e.target.value);
              if (deleteError) setDeleteError('');
            }}
            placeholder={user?.email || ''}
            autoComplete="off"
            required
          />

          <Input
            label="Current password"
            type="password"
            value={deletePassword}
            onChange={(e) => {
              setDeletePassword(e.target.value);
              if (deleteError) setDeleteError('');
            }}
            placeholder="Enter your password"
            autoComplete="current-password"
            error={deleteError || undefined}
            required
          />

          <div className="mt-6 flex items-center justify-end gap-3">
            <Button type="button" variant="secondary" onClick={closeDeleteModal} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              isLoading={isDeleting}
              disabled={
                !deletePassword ||
                deleteEmailInput.trim().toLowerCase() !== (user?.email || '').toLowerCase()
              }
            >
              Permanently delete
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
