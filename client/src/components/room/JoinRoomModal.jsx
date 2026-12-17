import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { joinRoomCodeSchema } from '../../utils/validators.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Modal } from '../ui/Modal.jsx';

function extractRoomCode(rawInput) {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/(?:\/join\/|\/room\/)([A-Za-z0-9_-]+)/);
  if (match?.[1]) {
    return match[1];
  }
  return trimmed.replace(/^\/+|\/+$/g, '');
}

export function JoinRoomModal({ isOpen, onClose }) {
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(joinRoomCodeSchema),
    defaultValues: { roomInput: '' },
  });

  useEffect(() => {
    if (!isOpen) reset();
  }, [isOpen, reset]);

  const onSubmit = ({ roomInput }) => {
    const code = extractRoomCode(roomInput);
    if (!code) return;
    onClose();
    navigate(`/join/${code}`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Join a room"
      description="Enter an 8-character room code or paste a full DevDynamics invite link."
      size="sm"
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Input
          label="Room code or invite link"
          placeholder="e.g. aB3xK9mQ or https://.../join/aB3xK9mQ"
          autoFocus
          spellCheck={false}
          autoCapitalize="none"
          required
          error={errors.roomInput?.message}
          {...register('roomInput')}
        />

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Continue</Button>
        </div>
      </form>
    </Modal>
  );
}

