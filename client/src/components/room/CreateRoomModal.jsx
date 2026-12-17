import { zodResolver } from '@hookform/resolvers/zod';
import { Code2, FileCode2, Server, Terminal } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { useRoomStore } from '../../store/roomStore.js';
import { createRoomSchema, ROOM_LANGUAGES, ROOM_TEMPLATES } from '../../utils/validators.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Select } from '../ui/Select.jsx';

export function CreateRoomModal({ isOpen, onClose }) {
  const createRoom = useRoomStore((state) => state.createRoom);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createRoomSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      description: '',
      language: 'javascript',
      template: 'blank',
      isPrivate: false,
      password: '',
    },
  });

  const selectedTemplate = watch('template');

  useEffect(() => {
    if (!isOpen) {
      reset();
    }
  }, [isOpen, reset]);

  const handleSelectTemplate = (tpl) => {
    setValue('template', tpl.value, { shouldValidate: true });
    if (tpl.language) {
      setValue('language', tpl.language, { shouldValidate: true });
    }
  };

  const onSubmit = async (values) => {
    try {
      const payload = {
        name: values.name,
        description: values.description,
        language: values.language,
        template: values.template,
        isPrivate: values.isPrivate,
      };
      if (values.password && values.password.trim().length > 0) {
        payload.password = values.password;
      }

      const room = await createRoom(payload);
      toast.success(`Room "${room.name}" created`);
      onClose();
      navigate(`/room/${room.roomId}`);
    } catch (error) {
      const message = error.response?.data?.message || 'Failed to create room';
      toast.error(message);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create a new room"
      description="Set up a collaborative workspace and invite your team."
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Input
          label="Room name"
          placeholder="e.g. Distributed Cache Prototype"
          required
          autoFocus
          error={errors.name?.message}
          {...register('name')}
        />

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-content">
            Starter template
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ROOM_TEMPLATES.map((tpl) => {
              const active = selectedTemplate === tpl.value;
              const TplIcon =
                tpl.value === 'express-api'
                  ? Server
                  : tpl.value === 'python-script'
                    ? Terminal
                    : tpl.value === 'react-playground'
                      ? Code2
                      : FileCode2;
              return (
                <button
                  key={tpl.value}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-border-default bg-app-bg text-content hover:border-border-strong'
                  }`}
                >
                  <TplIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">{tpl.label}</div>
                    <div className="mt-0.5 line-clamp-1 text-[11px] text-content-muted">
                      {tpl.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="room-description"
            className="text-sm font-medium text-content"
          >
            Description
          </label>
          <textarea
            id="room-description"
            rows={2}
            placeholder="Optional summary of what you're building..."
            className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-base text-content placeholder:text-content-subtle hover:border-content-subtle/50 focus:border-accent"
            {...register('description')}
          />
          {errors.description && (
            <p className="text-xs text-danger">
              {errors.description.message}
            </p>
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
            <label
              htmlFor="create-isPrivate"
              className="text-sm font-medium text-content"
            >
              Private room
            </label>
            <p className="text-xs text-content-muted">
              Mark this workspace as invite-only.
            </p>
          </div>
          <input
            id="create-isPrivate"
            type="checkbox"
            className="h-5 w-5 rounded border-border-strong bg-surface accent-indigo-500"
            {...register('isPrivate')}
          />
        </div>

        <Input
          label="Room password (optional)"
          type="password"
          autoComplete="new-password"
          placeholder="Leave blank for no password"
          error={errors.password?.message}
          {...register('password')}
        />

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            Create Room
          </Button>
        </div>
      </form>
    </Modal>
  );
}

