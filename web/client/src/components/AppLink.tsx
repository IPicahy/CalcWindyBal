import React from 'react';
import { PageKey, getPagePath } from '../routes';

interface AppLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: PageKey;
  onNavigate: (page: PageKey) => void;
  search?: string;
}

export const AppLink: React.FC<AppLinkProps> = ({
  to,
  onNavigate,
  search = '',
  onClick,
  children,
  ...rest
}) => {
  const href = `${getPagePath(to)}${search}`;

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    e.preventDefault();
    onNavigate(to);
  };

  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
};
