import { useEffect, useState } from 'react';
import { Button } from './Button.jsx';
import { Input } from './Input.jsx';
import { Modal } from './Modal.jsx';

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isLoading = false,
  confirmTextMatch,
}) {
  const [typedValue, setTypedValue] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setTypedValue('');
    }
  }, [isOpen]);

  const isConfirmEnabled = confirmTextMatch ? typedValue === confirmTextMatch : true;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} description={description} size="sm">
      {confirmTextMatch && (
        <div className="mb-4">
          <Input
            label={`Type "${confirmTextMatch}" to confirm`}
            value={typedValue}
            onChange={(e) => setTypedValue(e.target.value)}
            placeholder={confirmTextMatch}
            autoComplete="off"
          />
        </div>
      )}

      <div className="mt-6 flex items-center justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onClose} disabled={isLoading}>
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant={variant}
          isLoading={isLoading}
          disabled={!isConfirmEnabled}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

