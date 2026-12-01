import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

export type Locale = 'en' | 'vi'

const STORAGE_KEY = 'policy_assistant_locale'

function loadInitialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'vi' || saved === 'en') return saved
  } catch {
    // Ignore storage errors
  }
  return 'en'
}

export const PIPELINE_STAGE_VI: Record<string, { title: string; detail: string }> = {
  rewrite: {
    title: 'Viết lại truy vấn tùy chọn (Query Rewrite)',
    detail: 'Dịch và chuẩn hóa câu hỏi đa ngôn ngữ (Anh/Pháp), giữ nguyên mã sản phẩm và hợp nhất với câu hỏi gốc.',
  },
  prefilter: {
    title: 'Lọc RBAC & Thời gian trước truy xuất',
    detail: 'Áp dụng quyền truy cập (public/staff) và ngày hiệu lực (as_of) TRƯỚC khi tính điểm để không bao giờ rò rỉ đoạn nội bộ.',
  },
  hybrid: {
    title: 'Tìm kiếm Lai (SQLite FTS5 BM25 + Dense E5)',
    detail: 'Kết hợp BM25 bắt chính xác mã sản phẩm/từ khóa với vector đa ngôn ngữ multilingual-e5-small cho câu diễn đạt lại.',
  },
  rrf: {
    title: 'Hợp nhất thứ hạng RRF (Reciprocal Rank Fusion)',
    detail: 'Trộn top-20 kết quả từ BM25 và Dense dựa trên thứ hạng (k=60), không phụ thuộc thang điểm khác nhau.',
  },
  rerank: {
    title: 'Xếp hạng lại bằng Cross-Encoder',
    detail: 'Chấm điểm đồng thời cặp (câu hỏi, đoạn văn) bằng mmarco-mMiniLMv2-L12-H384-v1 để đẩy bằng chứng đúng nhất lên top-k.',
  },
  cite: {
    title: 'Kiểm chứng trích dẫn cấp mệnh đề (cite.py)',
    detail: 'Kiểm tra tất định từng mệnh đề JSON về mã chunk, con số và độ khớp từ vựng so với nguồn đã truy xuất.',
  },
}

interface LocaleContextValue {
  locale: Locale
  setLocale: (next: Locale) => void
  t: <T>(en: T, vi: T) => T
}

const LocaleContext = createContext<LocaleContextValue | null>(null)

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(loadInitialLocale)

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const t = useCallback(<T,>(en: T, vi: T): T => (locale === 'vi' ? vi : en), [locale])

  return (
    <LocaleContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </LocaleContext.Provider>
  )
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext)
  if (!ctx) {
    throw new Error('useLocale must be used within a LocaleProvider')
  }
  return ctx
}

export function LocaleToggle() {
  const { locale, setLocale } = useLocale()
  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
    >
      {(['en', 'vi'] as const).map((lang) => {
        const active = locale === lang
        return (
          <button
            key={lang}
            type="button"
            onClick={() => setLocale(lang)}
            className={`rounded-md px-2 py-1 text-[11px] font-semibold uppercase transition-colors ${
              active ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            {lang}
          </button>
        )
      })}
    </div>
  )
}
