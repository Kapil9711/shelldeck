import { FileText } from 'lucide-react';

/** Returns the explorer icon for a folder or file type. */
export function getFileIcon(name: string, isDirectory: boolean) {
  if (isDirectory) {
    return (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="#58a6ff" style={{ flexShrink: 0 }}>
        <path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
      </svg>
    );
  }
  const lower = name.toLowerCase();
  const badge = (label: string, bg: string, fg = '#0b0f14') => (
    <span
      aria-hidden="true"
      style={{
        width: 16,
        height: 16,
        borderRadius: 3,
        background: bg,
        color: fg,
        fontSize: 8.5,
        fontWeight: 700,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        letterSpacing: -0.3,
      }}
    >
      {label}
    </span>
  );

  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return badge('TS', '#3178c6', '#ffffff');
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return badge('JS', '#f7df1e');
  if (lower.endsWith('.json')) return badge('{}', '#cbcb41');
  if (lower.endsWith('.md')) return badge('MD', '#519aba', '#ffffff');
  if (lower.endsWith('.css')) return badge('#', '#42a5f5', '#ffffff');
  if (lower.endsWith('.html')) return badge('<>', '#e34c26', '#ffffff');
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.svg') || lower.endsWith('.webp')) {
    return badge('IMG', '#a371f7', '#ffffff');
  }
  if (lower.endsWith('.pem') || lower.endsWith('.key') || lower.endsWith('.env')) {
    return badge('KEY', '#f0883e');
  }
  if (lower.endsWith('.sh') || lower.endsWith('.zsh')) return badge('SH', '#3fb950');
  return <FileText size={15} color="#8b949e" style={{ flexShrink: 0 }} />;
}
