import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { useRoomStore } from '../../store/roomStore.js';
import { ROOM_LANGUAGES, updateRoomSchema } from '../../utils/validators.js';
import { Button } from '../ui/Button.jsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';
import { Input } from '../ui/Input.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Select } from '../ui/Select.jsx';

export function RoomSettingsModal({ isOpen, onClose, room }) {
  const updateRoom = useRoomStore((state) => state.updateRoom);
  const deleteRoom = useRoomStore((state) => state.deleteRoom);
  const navigate = useNavigate();

  const [removePassword, setRemovePassword] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(updateRoomSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      name: room?.name || '',
      description: room?.description || '',
      language: room?.language || 'javascript',
      isPrivate: Boolean(room?.isPrivate),
      password: '',
    },
  });

  useEffect(() => {
    if (isOpen && room) {
      reset({
        name: room.name || '',
        description: room.description || '',
        language: room.language || 'javascript',
        isPrivate: Boolean(room.isPrivate),
        password: '',
      });
      setRemovePassword(false);
    }
  }, [isOpen, room, reset]);

  const onSubmit = async (values) => {
    try {
      const payload = {
        name: values.name,
        description: values.description,
        language: values.language,
        isPrivate: values.isPrivate,
      };

      if (removePassword) {
        payload.password = '';
      } else if (values.password && values.password.trim().length > 0) {
        payload.password = values.password;
      }

      await updateRoom(room.roomId, payload);
      toast.success('Room settings updated');
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update room settings');
    }
  };

  const handleDeleteRoom = async () => {
    setIsDeleting(true);
    try {
      await deleteRoom(room.roomId);
      setConfirmDeleteOpen(false);
      onClose();
      toast.success('Room deleted');
      navigate('/dashboard', { replace: true });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete room');
    } finally {
      setIsDeleting(false);
    }
  };

  if (!room) return null;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Room settings"
        description="Manage workspace configuration, privacy, and access."
        size="lg"
      >
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <Input
            label="Room name"
            required
            error={errors.name?.message}
            {...register('name')}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="settings-description" className="text-sm font-medium text-content">
              Description
            </label>
            <textarea
              id="settings-description"
              rows={2}
              className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-base text-content placeholder:text-content-subtle hover:border-content-subtle/50 focus:border-accent"
              {...register('description')}
            />
            {errors.description && (
              <p className="text-xs text-danger">{errors.description.message}</p>
            )}
          </div>

          <Select
            label="Primary language"
            options={ROOM_LANGUAGES}
            error={errors.language?.message}
            {...register('language')}
          />

          <div className="flex items-center justify-between rounded-xl border border-border-default bg-app-bg px-4 py-3">
            <div>
              <label htmlFor="settings-isPrivate" className="text-sm font-medium text-content">
                Private room
              </label>
              <p className="text-xs text-content-muted">Restrict visibility to invited collaborators.</p>
            </div>
            <input
              id="settings-isPrivate"
              type="checkbox"
              className="h-5 w-5 rounded border-border-strong bg-surface accent-indigo-500"
              {...register('isPrivate')}
            />
          </div>

          <div className="space-y-2 rounded-xl border border-border-default bg-app-bg p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-content">
                <KeyRound className="h-4 w-4 text-warning" aria-hidden="true" />
                <span>
                  {room.hasPassword ? 'Password protection enabled' : 'No password set'}
                </span>
              </span>

              {room.hasPassword && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-danger">
                  <input
                    type="checkbox"
                    checked={removePassword}
                    onChange={(e) => setRemovePassword(e.target.checked)}
                    className="h-4 w-4 rounded border-border-strong bg-surface accent-rose-500"
                  />
                  <span>Remove password</span>
                </label>
              )}
            </div>

            {!removePassword && (
              <Input
                label={room.hasPassword ? 'Set new password' : 'Set password'}
                type="password"
                autoComplete="new-password"
                placeholder={
                  room.hasPassword ? 'Leave blank to keep current password' : 'Optional password'
                }
                error={errors.password?.message}
                {...register('password')}
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isSubmitting}>
              Save Changes
            </Button>
          </div>
        </form>

        <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-semibold text-danger">Danger zone</h2>
              <p className="mt-0.5 text-xs text-content-muted">
                Permanently delete this room and disconnect all active participants.
              </p>
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => setConfirmDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete Room</span>
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteRoom}
        title="Delete room permanently"
        description={`This action cannot be undone. All members will be disconnected from "${room.name}".`}
        confirmLabel="Delete Room"
        confirmTextMatch={room.name}
        isLoading={isDeleting}
      />
    </>
  );
}

