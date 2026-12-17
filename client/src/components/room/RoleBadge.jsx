import { Crown, Eye, Pencil } from 'lucide-react';
import { Badge } from '../ui/Badge.jsx';

const ROLE_CONFIG = {
  owner: {
    label: 'Owner',
    variant: 'amber',
    icon: Crown,
  },
  editor: {
    label: 'Editor',
    variant: 'indigo',
    icon: Pencil,
  },
  viewer: {
    label: 'Viewer',
    variant: 'default',
    icon: Eye,
  },
};

export function RoleBadge({ role = 'viewer', size = 'sm' }) {
  const config = ROLE_CONFIG[role] || ROLE_CONFIG.viewer;
  const Icon = config.icon;

  return (
    <Badge variant={config.variant} size={size}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      <span>{config.label}</span>
    </Badge>
  );
}

