import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { BlockNoteEditor, PartialBlock } from '@blocknote/core';
import { useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import '@blocknote/core/fonts/inter.css';
import '@blocknote/mantine/style.css';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Minus,
  Table,
  Link2,
  ImagePlus,
  Undo2,
  Redo2,
  Indent,
  Outdent,
  Highlighter,
  Palette,
  Video,
  Loader2,
} from 'lucide-react';
import { uploadBlogImage } from '../../services/blogService';
import { sanitizeBlogHtml } from '../../lib/blogSanitize';

export interface BlockNoteArticleEditorHandle {
  insertMarkdown: (markdown: string) => Promise<void>;
  appendMarkdown: (markdown: string) => Promise<void>;
  getSelectedText: () => string;
  replaceSelectedText: (text: string) => Promise<void>;
  updateBlockTextById: (blockId: string, newText: string) => Promise<boolean>;
  updateImageCaptionById: (blockId: string, caption: string) => Promise<boolean>;
  getDocument: () => { json: unknown[]; html: string };
}

interface BlockNoteArticleEditorProps {
  editorKey: string;
  initialContent: unknown[];
  siteSlug: string;
  articleId: string;
  onChange: (json: unknown[], html: string) => void;
  onUploadError?: (message: string) => void;
}

const TEXT_COLORS = [
  { label: 'Default', value: 'default', swatch: '#262626' },
  { label: 'Gray', value: 'gray', swatch: '#737373' },
  { label: 'Red', value: 'red', swatch: '#dc2626' },
  { label: 'Orange', value: 'orange', swatch: '#e8610a' },
  { label: 'Green', value: 'green', swatch: '#16a34a' },
  { label: 'Blue', value: 'blue', swatch: '#2563eb' },
  { label: 'Purple', value: 'purple', swatch: '#7c3aed' },
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: 'default', swatch: 'transparent' },
  { label: 'Yellow', value: 'yellow', swatch: '#fef08a' },
  { label: 'Orange', value: 'orange', swatch: '#fed7aa' },
  { label: 'Green', value: 'green', swatch: '#bbf7d0' },
  { label: 'Blue', value: 'blue', swatch: '#bfdbfe' },
  { label: 'Pink', value: 'pink', swatch: '#fbcfe8' },
];

const BlockNoteArticleEditor = forwardRef<BlockNoteArticleEditorHandle, BlockNoteArticleEditorProps>(
  function BlockNoteArticleEditor(
    { editorKey, initialContent, siteSlug, articleId, onChange, onUploadError },
    ref
  ) {
    const siteSlugRef = useRef(siteSlug);
    const articleIdRef = useRef(articleId);
    siteSlugRef.current = siteSlug;
    articleIdRef.current = articleId;

    const imageInputRef = useRef<HTMLInputElement | null>(null);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [showTextColors, setShowTextColors] = useState(false);
    const [showHighlights, setShowHighlights] = useState(false);

    const validInitial =
      Array.isArray(initialContent) && initialContent.length > 0
        ? (initialContent as PartialBlock[])
        : undefined;

    const editor: BlockNoteEditor = useCreateBlockNote(
      {
        initialContent: validInitial,
        uploadFile: async (file: File) => {
          setUploadingImage(true);
          try {
            return await uploadBlogImage(file, siteSlugRef.current, articleIdRef.current);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Image upload failed';
            onUploadError?.(msg);
            throw err;
          } finally {
            setUploadingImage(false);
          }
        },
      },
      [editorKey]
    );

    useImperativeHandle(
      ref,
      () => ({
        insertMarkdown: async (markdown: string) => {
          const blocks = await editor.tryParseMarkdownToBlocks(markdown);
          if (blocks.length > 0) {
            editor.replaceBlocks(editor.document, blocks);
            const rawHtml = await editor.blocksToHTMLLossy(editor.document);
            onChange(editor.document as unknown[], sanitizeBlogHtml(rawHtml));
          }
        },
        appendMarkdown: async (markdown: string) => {
          const blocks = await editor.tryParseMarkdownToBlocks(markdown);
          if (blocks.length > 0) {
            const last = editor.document[editor.document.length - 1];
            if (last) {
              editor.insertBlocks(blocks, last, 'after');
            } else {
              editor.replaceBlocks(editor.document, blocks);
            }
            const rawHtml = await editor.blocksToHTMLLossy(editor.document);
            onChange(editor.document as unknown[], sanitizeBlogHtml(rawHtml));
          }
        },
        getSelectedText: () => editor.getSelectedText() || '',
        replaceSelectedText: async (text: string) => {
          const blocks = await editor.tryParseMarkdownToBlocks(text);
          const cur = editor.getTextCursorPosition().block;
          if (blocks.length > 0) {
            editor.insertBlocks(blocks, cur, 'after');
          } else {
            editor.insertInlineContent(text);
          }
          const rawHtml = await editor.blocksToHTMLLossy(editor.document);
          onChange(editor.document as unknown[], sanitizeBlogHtml(rawHtml));
        },
        updateBlockTextById: async (blockId: string, newText: string) => {
          const target = editor.getBlock(blockId);
          if (!target) return false;
          editor.updateBlock(target, {
            content: [{ type: 'text', text: newText, styles: {} }],
          } as PartialBlock);
          const rawHtml = await editor.blocksToHTMLLossy(editor.document);
          onChange(editor.document as unknown[], sanitizeBlogHtml(rawHtml));
          return true;
        },
        updateImageCaptionById: async (blockId: string, caption: string) => {
          const target = editor.getBlock(blockId);
          if (!target || target.type !== 'image') return false;
          editor.updateBlock(target, {
            props: { caption },
          } as PartialBlock);
          const rawHtml = await editor.blocksToHTMLLossy(editor.document);
          onChange(editor.document as unknown[], sanitizeBlogHtml(rawHtml));
          return true;
        },
        getDocument: () => ({
          json: editor.document as unknown[],
          html: '',
        }),
      }),
      [editor, onChange]
    );

    useEffect(() => {
      let active = true;
      const syncInitial = async () => {
        const rawHtml = await editor.blocksToHTMLLossy(editor.document);
        if (active) {
          onChange(editor.document as unknown[], sanitizeBlogHtml(rawHtml));
        }
      };
      void syncInitial();
      return () => {
        active = false;
      };
    }, [editor]);

    const handleEditorChange = async () => {
      const rawHtml = await editor.blocksToHTMLLossy(editor.document);
      onChange(editor.document as unknown[], sanitizeBlogHtml(rawHtml));
    };

    const currentBlock = () => editor.getTextCursorPosition().block;

    const setBlockType = (
      type: 'paragraph' | 'heading' | 'bulletListItem' | 'numberedListItem' | 'checkListItem' | 'quote',
      level?: 1 | 2 | 3
    ) => {
      const block = currentBlock();
      if (type === 'heading') {
        editor.updateBlock(block, { type: 'heading', props: { level: level || 2 } });
      } else {
        editor.updateBlock(block, { type });
      }
      editor.focus();
    };

    const setAlignment = (align: 'left' | 'center' | 'right' | 'justify') => {
      const block = currentBlock();
      try {
        editor.updateBlock(block, {
          props: { textAlignment: align } as Record<string, string>,
        });
      } catch {
        // Ignore for block types that don't support textAlignment
      }
      editor.focus();
    };

    const insertBlockAfter = (block: PartialBlock) => {
      const cur = currentBlock();
      editor.insertBlocks([block], cur, 'after');
      editor.focus();
    };

    const handleToolbarLink = () => {
      const url = window.prompt('Enter link URL (https://...)');
      if (!url) return;
      const trimmed = url.trim();
      if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
        onUploadError?.('Only http://, https://, or relative / links are allowed.');
        return;
      }
      const selected = editor.getSelectedText();
      editor.createLink(trimmed, selected || trimmed);
      editor.focus();
    };

    const handleToolbarImageFile = async (file: File) => {
      setUploadingImage(true);
      try {
        const url = await uploadBlogImage(file, siteSlugRef.current, articleIdRef.current);
        const caption = window.prompt('Optional image caption / alt text:', '') || '';
        insertBlockAfter({
          type: 'image',
          props: { url, caption },
        } as PartialBlock);
      } catch (err) {
        onUploadError?.(err instanceof Error ? err.message : 'Image upload failed');
      } finally {
        setUploadingImage(false);
      }
    };

    const handleToolbarVideo = () => {
      const url = window.prompt('Enter video URL (YouTube or Vimeo):');
      if (!url) return;
      const trimmed = url.trim();
      if (!/^https:\/\//i.test(trimmed)) {
        onUploadError?.('Video URL must start with https://');
        return;
      }
      insertBlockAfter({
        type: 'video',
        props: { url: trimmed },
      } as PartialBlock);
    };

    const ToolBtn = ({
      onClick,
      title,
      children,
      active = false,
    }: {
      onClick: () => void;
      title: string;
      children: React.ReactNode;
      active?: boolean;
    }) => (
      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault();
          onClick();
        }}
        title={title}
        className={`p-1.5 rounded-md text-xs transition-colors ${
          active
            ? 'bg-primary-100 text-primary-700'
            : 'text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900'
        }`}
      >
        {children}
      </button>
    );

    return (
      <div className="border border-neutral-200 rounded-xl bg-white overflow-hidden shadow-card">
        {/* Always-Visible WordPad Formatting Ribbon */}
        <div className="px-2.5 py-2 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center gap-1">
          {/* Undo / Redo */}
          <ToolBtn onClick={() => editor.undo()} title="Undo (Ctrl/Cmd+Z)">
            <Undo2 className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => editor.redo()} title="Redo (Ctrl/Cmd+Shift+Z)">
            <Redo2 className="w-3.5 h-3.5" />
          </ToolBtn>

          <div className="h-4 w-px bg-neutral-200 mx-1" />

          {/* Block Style Selector */}
          <select
            aria-label="Text style"
            defaultValue="paragraph"
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'h1') setBlockType('heading', 1);
              else if (v === 'h2') setBlockType('heading', 2);
              else if (v === 'h3') setBlockType('heading', 3);
              else setBlockType('paragraph');
            }}
            className="border border-neutral-200 rounded-md px-2 py-1 text-xs bg-white text-neutral-700 focus:outline-none"
          >
            <option value="paragraph">Normal Text</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
          </select>

          <div className="h-4 w-px bg-neutral-200 mx-1" />

          {/* Inline Formatting */}
          <ToolBtn onClick={() => editor.toggleStyles({ bold: true })} title="Bold (Ctrl/Cmd+B)">
            <Bold className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => editor.toggleStyles({ italic: true })} title="Italic (Ctrl/Cmd+I)">
            <Italic className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => editor.toggleStyles({ underline: true })} title="Underline (Ctrl/Cmd+U)">
            <Underline className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => editor.toggleStyles({ strike: true })} title="Strikethrough">
            <Strikethrough className="w-3.5 h-3.5" />
          </ToolBtn>

          {/* Text Color */}
          <div className="relative">
            <ToolBtn
              onClick={() => {
                setShowTextColors((v) => !v);
                setShowHighlights(false);
              }}
              title="Text Color"
            >
              <Palette className="w-3.5 h-3.5" />
            </ToolBtn>
            {showTextColors && (
              <div className="absolute left-0 top-8 z-30 bg-white border border-neutral-200 rounded-lg shadow-card-md p-1.5 flex gap-1">
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.label}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (c.value === 'default') editor.removeStyles({ textColor: '' });
                      else editor.addStyles({ textColor: c.value });
                      setShowTextColors(false);
                    }}
                    className="w-5 h-5 rounded border border-neutral-200"
                    style={{ backgroundColor: c.swatch }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Highlight Color */}
          <div className="relative">
            <ToolBtn
              onClick={() => {
                setShowHighlights((v) => !v);
                setShowTextColors(false);
              }}
              title="Highlight Color"
            >
              <Highlighter className="w-3.5 h-3.5" />
            </ToolBtn>
            {showHighlights && (
              <div className="absolute left-0 top-8 z-30 bg-white border border-neutral-200 rounded-lg shadow-card-md p-1.5 flex gap-1">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.label}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (c.value === 'default') editor.removeStyles({ backgroundColor: '' });
                      else editor.addStyles({ backgroundColor: c.value });
                      setShowHighlights(false);
                    }}
                    className="w-5 h-5 rounded border border-neutral-300"
                    style={{ backgroundColor: c.swatch }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-neutral-200 mx-1" />

          {/* Alignment */}
          <ToolBtn onClick={() => setAlignment('left')} title="Align Left">
            <AlignLeft className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => setAlignment('center')} title="Align Center">
            <AlignCenter className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => setAlignment('right')} title="Align Right">
            <AlignRight className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => setAlignment('justify')} title="Justify">
            <AlignJustify className="w-3.5 h-3.5" />
          </ToolBtn>

          <div className="h-4 w-px bg-neutral-200 mx-1" />

          {/* Lists & Indentation */}
          <ToolBtn onClick={() => setBlockType('bulletListItem')} title="Bulleted List">
            <List className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => setBlockType('numberedListItem')} title="Numbered List">
            <ListOrdered className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => setBlockType('checkListItem')} title="Checklist">
            <CheckSquare className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => editor.nestBlock()} title="Indent">
            <Indent className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={() => editor.unnestBlock()} title="Outdent">
            <Outdent className="w-3.5 h-3.5" />
          </ToolBtn>

          <div className="h-4 w-px bg-neutral-200 mx-1" />

          {/* Quote, Divider, Table, Link, Image, Video */}
          <ToolBtn onClick={() => setBlockType('quote')} title="Blockquote">
            <Quote className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn
            onClick={() => insertBlockAfter({ type: 'divider' } as PartialBlock)}
            title="Horizontal Divider"
          >
            <Minus className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn
            onClick={() =>
              insertBlockAfter({
                type: 'table',
                content: {
                  type: 'tableContent',
                  rows: [
                    { cells: [['Header 1'], ['Header 2'], ['Header 3']] },
                    { cells: [['Cell 1'], ['Cell 2'], ['Cell 3']] },
                  ],
                },
              } as PartialBlock)
            }
            title="Insert Table"
          >
            <Table className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn onClick={handleToolbarLink} title="Insert / Edit Hyperlink">
            <Link2 className="w-3.5 h-3.5" />
          </ToolBtn>
          <ToolBtn
            onClick={() => imageInputRef.current?.click()}
            title="Upload & Insert Image"
          >
            {uploadingImage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-600" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5" />
            )}
          </ToolBtn>
          <ToolBtn onClick={handleToolbarVideo} title="Insert Video URL">
            <Video className="w-3.5 h-3.5" />
          </ToolBtn>

          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleToolbarImageFile(f);
              e.target.value = '';
            }}
          />
        </div>

        {/* Sub-bar */}
        <div className="px-3 py-1 bg-white border-b border-neutral-100 flex items-center justify-between text-[11px] text-neutral-400">
          <span>
            Type <kbd className="px-1 py-0.5 bg-neutral-50 border border-neutral-200 rounded text-[10px]">/</kbd> for quick blocks · Drag &amp; drop or paste images
          </span>
          {uploadingImage && (
            <span className="text-primary-600 font-medium">Uploading image to Storage...</span>
          )}
        </div>

        {/* Editor Surface */}
        <div className="min-h-[440px] py-3 px-2 sm:px-4 [&_.bn-editor]:min-h-[400px]">
          <BlockNoteView
            editor={editor}
            theme="light"
            onChange={() => {
              void handleEditorChange();
            }}
          />
        </div>
      </div>
    );
  }
);

export default BlockNoteArticleEditor;
