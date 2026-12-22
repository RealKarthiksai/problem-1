"use client";

import React from "react";

interface MessageContentProps {
  text: string;
  onCitationClick?: (page: number) => void;
}

const CITE_AND_BOLD_RE = /(\[p\.\s*\d+\]|\*\*[^*]+\*\*)/g;
const PAGE_NUM_RE = /\[p\.\s*(\d+)\]/;

function renderInline(line: string, keyPrefix: string, onCitationClick?: (page: number) => void) {
  const parts = line.split(CITE_AND_BOLD_RE);
  return parts.map((part, idx) => {
    const pageMatch = part.match(PAGE_NUM_RE);
    if (pageMatch) {
      const page = Number(pageMatch[1]);
      return (
        <button
          key={`${keyPrefix}-c-${idx}`}
          type="button"
          className="cite-pill"
          onClick={() => onCitationClick?.(page)}
          title={`View handbook excerpt from PDF page ${page}`}
        >
          p. {page}
        </button>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={`${keyPrefix}-b-${idx}`}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

/**
 * Lightweight safe renderer for grounded handbook answers:
 * supports paragraphs, plain bullet lists, **bold**, and clickable [p. N] citation pills.
 */
export const MessageContent: React.FC<MessageContentProps> = ({ text, onCitationClick }) => {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let paraLines: string[] = [];

  const flushParagraph = () => {
    if (paraLines.length === 0) return;
    const key = `p-${blocks.length}`;
    blocks.push(
      <p key={key}>
        {paraLines.map((line, i) => (
          <React.Fragment key={`${key}-${i}`}>
            {i > 0 && <br />}
            {renderInline(line, `${key}-${i}`, onCitationClick)}
          </React.Fragment>
        ))}
      </p>,
    );
    paraLines = [];
  };

  const flushList = () => {
    if (listItems.length === 0) return;
    const key = `ul-${blocks.length}`;
    blocks.push(
      <ul key={key}>
        {listItems.map((item, i) => (
          <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`, onCitationClick)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }
    const bulletMatch = trimmed.match(/^(?:[-•*]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      flushParagraph();
      listItems.push(bulletMatch[1]);
    } else {
      flushList();
      paraLines.push(trimmed);
    }
  }

  flushParagraph();
  flushList();

  return <div className="msg-rich">{blocks}</div>;
};
