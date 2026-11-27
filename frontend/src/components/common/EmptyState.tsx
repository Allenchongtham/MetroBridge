import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
}

export function EmptyState({ icon, title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-6 text-center">
      {icon && <div className="text-mut">{icon}</div>}
      <div className="text-xs font-medium text-sec">{title}</div>
      {description && <div className="text-[11px] text-mut">{description}</div>}
    </div>
  );
}
