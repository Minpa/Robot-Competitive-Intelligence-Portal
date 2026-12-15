// Remove trailing /api if present (Railway may add it automatically)
import type { AIAgentInput, AnalysisResult } from '@/types/insight-pipeline';
import type { CiMatrixData, CiCompetitor, CiNewCompetitorRequest, CiValueUpdateRequest, CiValueHistoryEntry, CiFreshnessSummary, CiStagingEntry, CiMonitorAlert, BenchmarkData, HandBenchmarkData } from '@/types/ci-update';
import type { TechTrendReport, TechTrendAnalysisStatus, TechTrendAnalyzeResponse } from '@/types/tech-trend-report';
import type {
  TechTrendTimeline,
  TechTrendTimelineInsightResponse,
  HandTopicClassificationStatus,
  HandTopicClassifyResponse,
} from '@/types/tech-trend-timeline';
import type { ActuatorMapResponse } from '@/types/actuator-map';
import type {
  WeeklyBriefAdminEdits,
  WeeklyBriefDraftListItem,
  WeeklyBriefGenerateResponse,
  WeeklyBriefListItem,
  WeeklyBriefResponse,
  WeeklyBriefRunStatus,
} from '@/types/weekly-brief';
import type { ArgosIExportGenerateResponse, ArgosIExportRunStatus } from '@/types/argos-i-export';
import type { ArgosIAdminRequestItem, ArgosIAdminRequestsResponse, ArgosIRequestsStats } from '@/types/argos-i-requests';
import type { DataCoverageResponse } from '@/types/data-coverage';
import type {
  DemandAdminListResponse,
  DemandAdminSignal,
  DemandAdminStateFilter,
  DemandAdminStatus,
  DemandMonths,
  DemandOverview,
  DemandSignalListResponse,
  DemandSignalQuery,
} from '@/types/demand';
import type { SpecRangeResponse } from '@/types/spec-range';
import type { DemandAnalysisDetail, DemandAnalysisStatus, DemandAnalysisSummary, DemandReport } from '@/types/demand-report';
import { buildSignalQueryString } from '@/lib/demand-view';
const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const API_BASE = rawApiUrl.endsWith('/api') ? rawApiUrl : `${rawApiUrl}/api`;

export interface GlobalFilterParams {
  startDate?: string;
  endDate?: string;
  regions?: string[];
  segments?: string[];
}

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    if (typeof window !== 'undefined') {
      if (token) {
        localStorage.setItem('auth_token', token);
      } else {
        localStorage.removeItem('auth_token');
      }
    }
  }

  getToken(): string | null {
    if (this.token) return this.token;
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem('auth_token');
    }
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${API_BASE}${endpoint}`;
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    const token = this.getToken();
    if (token) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Request failed' }));
      // 메시지는 종전과 같다. 상태 코드와 본문(예: retryAfterSec)은 필요한 호출부만 읽는다
      throw Object.assign(new Error(error.error || `HTTP ${response.status}`), { status: response.status, payload: error });
    }

    return response.json();
  }

  // Auth
  async login(email: string, password: string) {
    const result = await this.request<{ user: any; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.setToken(result.token);
    return result;
  }

  async register(email: string, password: string) {
    const result = await this.request<{ user: any; token: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.setToken(result.token);
    return result;
  }

  async logout() {
    await this.request('/auth/logout', { method: 'POST' }).catch(() => {});
    this.setToken(null);
  }

  async getMe() {
    return this.request<any>('/auth/me');
  }

  // 허용된 이메일 관리
  async getAllowedEmails() {
    return this.request<{ emails: { id: string; email: string; note: string | null; createdAt: string }[] }>('/auth/allowed-emails');
  }

  async addAllowedEmail(email: string, note?: string) {
    return this.request<{ success: boolean; message: string }>('/auth/allowed-emails', {
      method: 'POST',
      body: JSON.stringify({ email, note }),
    });
  }

  async removeAllowedEmail(email: string) {
    return this.request<{ success: boolean; message: string }>(`/auth/allowed-emails/${encodeURIComponent(email)}`, {
      method: 'DELETE',
    });
  }

  // Companies
  async getCompanies(params?: Record<string, string>) {
    const query = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.request<{ items: any[]; total: number }>(`/companies${query}`);
  }

  async getCompany(id: string) {
    return this.request<any>(`/companies/${id}`);
  }

  // Products
  async getProducts(params?: Record<string, string>) {
    const query = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.request<{ items: any[]; total: number }>(`/products${query}`);
  }

  async getProduct(id: string) {
    return this.request<any>(`/products/${id}`);
  }

  async getProductDetails(id: string) {
    return this.request<any>(`/products/${id}/details`);
  }

  async getProductTimeline(id: string) {
    return this.request<any[]>(`/products/${id}/timeline`);
  }

  // Articles
  async getArticles(params?: Record<string, string>) {
    const query = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.request<{ items: any[]; total: number }>(`/articles${query}`);
  }

  async getArticle(id: string) {
    return this.request<any>(`/articles/${id}`);
  }

  async getCompanyFreshness() {
    return this.request<
      { companyId: string; companyName: string; lastPublishedAt: string | null; articleCount: number }[]
    >(`/articles/freshness/by-company`);
  }

  async getVideoTrendSummary() {
    return this.request<{
      summary: string;
      headline?: string;
      points?: { title: string; body: string }[];
      generatedAt: string;
      source: string;
    }>(`/articles/video-trends/summary`);
  }

  async getVideoTrendTopVideos() {
    return this.request<{
      id: string;
      title: string;
      url: string;
      thumbnail: string | null;
      views: number;
      growthRate: number;
      publishedAt: string | null;
      channel?: string;
    }[]>(`/articles/video-trends/top`);
  }

  // ── 영상 → DB 연동 (로봇 후보큐) ──
  async getRobotCandidates() {
    return this.request<any[]>(`/video-sync/robot-candidates`);
  }
  async runVideoSync() {
    return this.request<any>(`/video-sync/run`, { method: 'POST' });
  }
  async enrichRobotSpecs() {
    return this.request<any>(`/video-sync/enrich-specs`, { method: 'POST' });
  }
  async getAppCaseCandidates() {
    return this.request<any[]>(`/video-sync/app-case-candidates`);
  }
  async extractAppCases() {
    return this.request<any>(`/video-sync/extract-app-cases`, { method: 'POST' });
  }
  async approveAppCase(id: string) {
    return this.request<any>(`/video-sync/app-case-candidates/${id}/approve`, { method: 'POST' });
  }
  async rejectAppCase(id: string) {
    return this.request<any>(`/video-sync/app-case-candidates/${id}/reject`, { method: 'POST' });
  }
  async approveRobotCandidate(id: string, body?: Record<string, unknown>) {
    return this.request<any>(`/video-sync/robot-candidates/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    });
  }
  async rejectRobotCandidate(id: string) {
    return this.request<any>(`/video-sync/robot-candidates/${id}/reject`, { method: 'POST' });
  }
  async analyzeVideoContent(articleId: string) {
    return this.request<any>(`/video-sync/analyze-video/${articleId}`, { method: 'POST' });
  }
  async runVideoContentAnalysisBatch(limit?: number) {
    return this.request<any>(`/video-sync/analyze-videos`, { method: 'POST', body: JSON.stringify({ limit }) });
  }
  async getAnalyzedVideos() {
    return this.request<any[]>(`/video-sync/analyzed-videos`);
  }
  async getEventVideos(eventKey: string) {
    return this.request<any[]>(`/video-sync/event-videos/${eventKey}`);
  }
  async runEventBriefBatch(eventKey?: string, limit?: number) {
    return this.request<any>(`/video-sync/brief-event-videos`, { method: 'POST', body: JSON.stringify({ eventKey, limit }) });
  }
  async briefEventVideo(id: string, eventKey?: string) {
    return this.request<any>(`/video-sync/event-videos/${id}/brief`, { method: 'POST', body: JSON.stringify({ eventKey }) });
  }
  async getEventTrendSummary(eventKey: string) {
    return this.request<{
      summary: {
        headline: string;
        points: (string | { text: string; videoIds: string[] })[];
        techPoints?: (string | { text: string; videoIds: string[] })[];
        basedOn: number;
        generatedAt: string;
        trendVersion?: 2;
      } | null;
    }>(`/video-sync/event-videos/${eventKey}/trend-summary`);
  }
  async getEventTechInsight(eventKey: string) {
    return this.request<{
      insight: { points: string[]; sources: string[]; generatedAt: string; model: string } | null;
    }>(`/video-sync/event-videos/${eventKey}/tech-insight`);
  }
  async getEventStats(eventKey: string) {
    return this.request<{
      totalVideos: number;
      briefedVideos: number;
      categoryDistribution: { category: string; count: number }[];
      topCompanies: { name: string; count: number }[];
      topKeywords: { name: string; count: number }[];
      uniqueCompanyCount: number;
      uniqueKeywordCount: number;
      weeklyUploads: { weekStart: string; count: number }[];
      techAxes: { axis: string; count: number; keywords: { name: string; count: number }[] }[];
    }>(`/video-sync/event-videos/${eventKey}/stats`);
  }
  async getEventCesDemo(eventKey: string) {
    return this.request<{
      videos: {
        id: string;
        title: string;
        titleKo: string | null;
        url: string;
        thumbnail: string | null;
        cesDemo: {
          teleop: boolean;
          audience: boolean;
          difficulty: number;
          publicFriendly: number;
          funFactor: number;
          demoIdea: string;
          analyzedAt: string;
          model: string;
        };
      }[];
      insight: { points: string[]; generatedAt: string; model: string } | null;
      candidateTotal: number;
    }>(`/video-sync/event-videos/${eventKey}/ces-demo`);
  }
  async runCesDemoBatch(eventKey?: string, limit?: number) {
    return this.request<any>(`/video-sync/event-videos/ces-demo-batch`, {
      method: 'POST',
      body: JSON.stringify({ eventKey, limit }),
    });
  }
  async downloadEventPpt(eventKey: string): Promise<void> {
    const token = this.getToken();
    const res = await fetch(`${API_BASE}/video-sync/event-videos/${eventKey}/export-ppt`, {
      method: 'POST',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new Error('PPT 생성 실패');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wrc2026-videos.pptx';
    a.click();
    URL.revokeObjectURL(url);
  }

  async downloadEventReportPpt(eventKey: string): Promise<void> {
    const token = this.getToken();
    const res = await fetch(`${API_BASE}/video-sync/event-videos/${eventKey}/export-report-ppt`, {
      method: 'POST',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error || '임원 보고서 PPT 생성 실패');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wrc2026-report.pptx';
    a.click();
    URL.revokeObjectURL(url);
  }

  async getTechTrendSummary(domain: string) {
    return this.request<{
      summary: string;
      headline?: string;
      points?: { title: string; body: string }[];
      generatedAt: string;
      source: string;
    }>(`/articles/tech-trends/${domain}/summary`);
  }

  /** 단위기술 축 공유용 리포트 (최근 N일 영상 + 논문 + AI 시사점) */
  async getTechTrendReport(domain: string, days = 30) {
    return this.request<TechTrendReport>(`/articles/tech-trends/${domain}/report?days=${days}`);
  }

  /** 핸드 리포트 대상 영상 전체 Gemini 분석 + 핸드 관련성 판정 시작 (관리자) */
  async startTechTrendAnalysis(domain: string, days = 30) {
    return this.request<TechTrendAnalyzeResponse>(`/articles/tech-trends/${domain}/analyze?days=${days}`, {
      method: 'POST',
    });
  }

  /** 분석 배치 진행 상태 (관리자) */
  async getTechTrendAnalysisStatus(domain: string) {
    return this.request<TechTrendAnalysisStatus>(`/articles/tech-trends/${domain}/analyze/status`);
  }

  // ───────── 주간 브리프 (/share/weekly) ─────────

  /** 최신 주간 브리프 (없으면 404 'not_found' 로 throw) */
  async getWeeklyBriefLatest() {
    return this.request<WeeklyBriefResponse>('/weekly-brief/latest');
  }

  /** 특정 주(월요일 'YYYY-MM-DD') 주간 브리프 */
  async getWeeklyBrief(weekStart: string) {
    return this.request<WeeklyBriefResponse>(`/weekly-brief/${encodeURIComponent(weekStart)}`);
  }

  /** 최근 주간 브리프 목록 (week_start 내림차순) */
  async listWeeklyBriefs(limit = 26) {
    return this.request<{ items: WeeklyBriefListItem[] }>(`/weekly-brief?limit=${limit}`);
  }

  /** 주간 브리프 즉시 생성 (관리자). 202 시작 / 200 skipped:exists, 400·409(already_running, has_edits)는 throw. discardEdits: 편집이 있는 초안을 버리고 다시 생성 */
  async generateWeeklyBrief(body: { weekStart?: string; force?: boolean; discardEdits?: boolean } = {}) {
    return this.request<WeeklyBriefGenerateResponse>('/admin/weekly-brief/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** 주간 브리프 생성 진행 상태 (관리자) */
  async getWeeklyBriefStatus() {
    return this.request<WeeklyBriefRunStatus>('/admin/weekly-brief/status');
  }

  /** v3 발행 전 초안 목록 (관리자) */
  async listWeeklyBriefDrafts() {
    return this.request<{ items: WeeklyBriefDraftListItem[] }>('/admin/weekly-brief/drafts');
  }

  /** v3 초안의 AI 원문·편집본·효과 payload·이력 (관리자). 초안이 없으면 404 'not_found' */
  async getWeeklyBriefEdits(weekStart: string) {
    return this.request<WeeklyBriefAdminEdits>(`/admin/weekly-brief/${encodeURIComponent(weekStart)}/edits`);
  }

  /** v3 편집 저장 (관리자). 값이 null 이면 AI 원문으로 되돌림. 409 'rev_conflict' · 400 'invalid_edit' 는 throw */
  async saveWeeklyBriefEdits(weekStart: string, body: { rev: number; edits: Record<string, string | null> }) {
    return this.request<{ rev: number; editedAt: string; warnings: { path: string; codes: string[] }[] }>(`/admin/weekly-brief/${encodeURIComponent(weekStart)}/edits`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  /** v3 발행 (관리자). 409 'rev_conflict' · 422 'guard_failed' 는 throw */
  async publishWeeklyBrief(weekStart: string, body: { rev: number }) {
    return this.request<{ publishState: 'published'; publishedAt: string }>(`/admin/weekly-brief/${encodeURIComponent(weekStart)}/publish`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** v3 발행 내리기 (관리자) — 사용자 화면에서 사라지고 초안으로 돌아간다 */
  async unpublishWeeklyBrief(weekStart: string) {
    return this.request<{ publishState: 'draft' }>(`/admin/weekly-brief/${encodeURIComponent(weekStart)}/unpublish`, { method: 'POST' });
  }

  // ───────── ARGOS_I 일일 스냅샷 (관리자) ─────────

  // 데이터 커버리지 (관리자 전용, 읽기 전용 집계)
  async getDataCoverage(compareTo?: string) {
    const qs = compareTo ? `?compareTo=${encodeURIComponent(compareTo)}` : '';
    return this.request<DataCoverageResponse>(`/admin/data-coverage${qs}`);
  }

  // TTL 을 무시하고 재계산 — 마지막 계산 후 30초 이내면 429 refresh_throttled
  async refreshDataCoverage() {
    return this.request<DataCoverageResponse>('/admin/data-coverage/refresh', { method: 'POST', body: JSON.stringify({}) });
  }

  /** ARGOS_I 내보내기 상태 (관리자). 토큰 값·길이는 응답에 없고 설정 여부(tokenConfigured)만 있다 */
  async getArgosIExportStatus() {
    return this.request<ArgosIExportRunStatus>('/admin/argos-i/export/status');
  }

  /** 오늘(KST) 번들 지금 생성 (관리자). 202 시작, 409 이미 실행 중 은 throw */
  async generateArgosIExport() {
    return this.request<ArgosIExportGenerateResponse>('/admin/argos-i/export/generate', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  // ───────── ARGOS_I 요청 인터페이스 (관리자) ─────────

  /** 요청 목록 (note 포함, 관리자 전용). status 는 쉼표 구분 */
  async getArgosIRequests(status?: string, limit = 100) {
    const qs = new URLSearchParams({ limit: String(limit), ...(status ? { status } : {}) });
    return this.request<ArgosIAdminRequestsResponse>(`/admin/argos-i/requests?${qs.toString()}`);
  }

  async getArgosIRequestsStats() {
    return this.request<ArgosIRequestsStats>('/admin/argos-i/requests/stats');
  }

  async approveArgosIRequest(id: string) {
    return this.request<ArgosIAdminRequestItem>(`/admin/argos-i/requests/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify({}) });
  }

  async rejectArgosIRequest(id: string) {
    return this.request<ArgosIAdminRequestItem>(`/admin/argos-i/requests/${encodeURIComponent(id)}/reject`, { method: 'POST', body: JSON.stringify({}) });
  }

  /** 서킷 브레이커 해제 */
  async resumeArgosIRequests() {
    return this.request<{ suspended: boolean }>('/admin/argos-i/requests/resume', { method: 'POST', body: JSON.stringify({}) });
  }

  // ───────── 폼팩터별 수요 ─────────

  /** 폼팩터별 수요 집계 (로그인 사용자). months 는 6·12·24 */
  async getDemandOverview(months: DemandMonths = 12) {
    return this.request<DemandOverview>(`/demand/overview?months=${months}`);
  }

  /** 폼팩터별 수요 리포트 — 화면 전체를 한 번에 (로그인 사용자). months 는 6·12·24 */
  async getDemandReport(months: DemandMonths = 12) {
    return this.request<DemandReport>(`/demand/report?months=${months}`);
  }

  /** 수요 사례 목록 (로그인 사용자, 공개 대상만). 쿼리 조립은 demand-view 의 순수 함수가 맡는다 */
  async getDemandSignals(params: DemandSignalQuery = {}) {
    return this.request<DemandSignalListResponse>(`/demand/signals?${buildSignalQueryString(params)}`);
  }

  /** 수요 사례 추출 상태 (관리자) */
  async getDemandAdminStatus() {
    return this.request<DemandAdminStatus>('/admin/demand-signals/status');
  }

  /** 관리자용 수요 사례 목록 — 검토 상태별 */
  async getDemandAdminSignals(state: DemandAdminStateFilter = 'pending', page = 1, limit = 20) {
    const qs = new URLSearchParams({ state, page: String(page), limit: String(limit) });
    return this.request<DemandAdminListResponse>(`/admin/demand-signals?${qs.toString()}`);
  }

  /** 수요 사례 추출을 지금 실행 (관리자). 202 시작, 409 이미 실행 중 은 throw */
  async runDemandSignals() {
    return this.request<{ started: boolean }>('/admin/demand-signals/run', { method: 'POST', body: JSON.stringify({}) });
  }

  async approveDemandSignal(id: string) {
    return this.request<DemandAdminSignal>(`/admin/demand-signals/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify({}) });
  }

  async rejectDemandSignal(id: string) {
    return this.request<DemandAdminSignal>(`/admin/demand-signals/${encodeURIComponent(id)}/reject`, { method: 'POST', body: JSON.stringify({}) });
  }

  // 수요 분석 문장 검토·발행 (관리자)

  async getDemandAnalysisStatus() {
    return this.request<DemandAnalysisStatus>('/admin/demand-analysis/status');
  }

  async getDemandAnalysisDrafts(months: 6 | 12 | 24 = 12) {
    return this.request<{ items: DemandAnalysisSummary[] }>(`/admin/demand-analysis/drafts?months=${months}`);
  }

  async getDemandAnalysis(id: string) {
    return this.request<DemandAnalysisDetail>(`/admin/demand-analysis/${encodeURIComponent(id)}`);
  }

  /** 문장 편집 — 값이 null 이면 편집을 되돌리고, 빈 문자열이면 그 항목을 숨긴다. rev 가 다르면 409 */
  async editDemandAnalysis(id: string, body: { rev: number; edits: Record<string, string | null> }) {
    return this.request<{ rev: number; editedAt: string; warnings: Record<string, string[]> }>(`/admin/demand-analysis/${encodeURIComponent(id)}/edits`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async publishDemandAnalysis(id: string, body: { rev: number }) {
    return this.request<{ publishState: 'published'; publishedAt: string }>(`/admin/demand-analysis/${encodeURIComponent(id)}/publish`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async unpublishDemandAnalysis(id: string) {
    return this.request<{ publishState: 'draft' }>(`/admin/demand-analysis/${encodeURIComponent(id)}/unpublish`, { method: 'POST', body: JSON.stringify({}) });
  }

  /** 지금 생성 — 202 시작, 200 건너뜀(skipped 사유), 409 이미 실행 중 */
  async generateDemandAnalysis(body: { force?: boolean; discardEdits?: boolean } = {}) {
    return this.request<{ started: boolean; skipped?: 'unchanged' | 'disabled' | 'no_api_key' | 'has_edits' | 'daily_cap' }>('/admin/demand-analysis/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** 핸드 기술 시계열 트렌드 (수집 시작 이후 전체 기간, days 무관) */
  async getTechTrendTimeline(domain: string) {
    return this.request<TechTrendTimeline>(`/articles/tech-trends/${domain}/timeline`);
  }

  /** 시계열 AI 해설 (항상 200 { status, insight }) */
  async getTechTrendTimelineInsight(domain: string) {
    return this.request<TechTrendTimelineInsightResponse>(`/articles/tech-trends/${domain}/timeline/insight`);
  }

  /** 핸드 논문·영상 서브토픽 분류 배치 시작 (관리자) */
  async startHandTopicClassification(domain: string) {
    return this.request<HandTopicClassifyResponse>(`/articles/tech-trends/${domain}/classify`, {
      method: 'POST',
    });
  }

  /** 분류 배치 진행 상태 (관리자) */
  async getHandTopicClassificationStatus(domain: string) {
    return this.request<HandTopicClassificationStatus>(`/articles/tech-trends/${domain}/classify/status`);
  }

  /** 액추에이터 관점 경쟁사 포지션·공급망 맵 (서버 캐시 10분, 쿼리 없음) */
  async getActuatorMap() {
    return this.request<ActuatorMapResponse>('/actuator-map');
  }

  async importArticlesFromExcel(file: File, updateExisting = true) {
    const url = `${API_BASE}/articles/import-excel`;
    const token = this.getToken();

    const formData = new FormData();
    formData.append('file', file);
    formData.append('updateExisting', updateExisting ? 'true' : 'false');

    const headers: HeadersInit = {};
    if (token) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'POST',
      body: formData,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
  }

  // Keywords
  async getKeywords(params?: Record<string, string>) {
    const query = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.request<{ items: any[]; total: number }>(`/keywords${query}`);
  }

  async getTrendingKeywords() {
    return this.request<any[]>('/keywords/trending');
  }

  // Search
  async search(query: string) {
    return this.request<any>(`/search?q=${encodeURIComponent(query)}`);
  }

  async autocomplete(prefix: string) {
    return this.request<any[]>(`/search/autocomplete?prefix=${encodeURIComponent(prefix)}`);
  }

  // Dashboard
  async getDashboardSummary() {
    return this.request<any>('/dashboard/summary');
  }

  async getWeeklyHighlights() {
    return this.request<{
      periodStart: string;
      periodEnd: string;
      categories: {
        product: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
        technology: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
        industry: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
        other: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
      };
      productTypes: {
        robot: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
        rfm: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
        soc: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
        actuator: Array<{ id: string; title: string; summary: string; source: string; url: string; publishedAt: string | null }>;
      };
    }>('/dashboard/highlights');
  }

  // Executive Insight (LLM-generated)
  async getExecutiveInsight(days: number = 7, model: 'gpt-4o' | 'claude' = 'gpt-4o') {
    return this.request<{
      title: string;
      summary: string;
      details: string;
      periodStart: string;
      periodEnd: string;
      keyMetrics: {
        newRobots: number;
        newPocs: number;
        newInvestments: number;
        newProductions: number;
      };
      highlights: string[];
      risks: string[];
      opportunities: string[];
      generatedAt: string;
    }>(`/dashboard/executive-insight?days=${days}&model=${model}`);
  }

  // Timeline Trend Data (monthly events/products)
  async getTimelineTrendData(months: number = 12, segment?: string) {
    const params = new URLSearchParams({ months: String(months) });
    if (segment && segment !== 'all') params.append('segment', segment);
    return this.request<Array<{
      month: string;
      year: number;
      eventCount: number;
      newProducts: number;
      yearlyNewProducts?: number;
      investments: number;
      pocs: number;
      productions: number;
    }>>(`/dashboard/timeline-trend?${params.toString()}`);
  }

  // Company Scatter Data (talent vs products)
  async getCompanyScatterData() {
    return this.request<Array<{
      id: string;
      name: string;
      talentSize: number;
      productCount: number;
      eventCount: number;
      segment: 'industrial' | 'home' | 'service' | 'mixed';
      country: string;
      recentEvent?: string;
    }>>('/dashboard/company-scatter');
  }

  // Segment Detail (for drawer)
  async getSegmentDetail(locomotion: string, purpose: string) {
    return this.request<{
      locomotion: string;
      purpose: string;
      totalRobots: number;
      topCompanies: Array<{
        id: string;
        name: string;
        country: string;
        logoUrl?: string;
        mainProduct: string;
        mainSpec: string;
      }>;
      recentEvents: Array<{
        id: string;
        date: string;
        type: 'investment' | 'poc' | 'production' | 'other';
        description: string;
      }>;
      robots: Array<{
        id: string;
        name: string;
        companyName: string;
        commercializationStage: string;
        dofCount?: number;
        payloadKg?: number;
        mainSoc?: string;
      }>;
    }>(`/dashboard/segment-detail?locomotion=${encodeURIComponent(locomotion)}&purpose=${encodeURIComponent(purpose)}`);
  }

  async getTimeline(params?: Record<string, string>) {
    const query = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.request<any[]>(`/dashboard/timeline${query}`);
  }

  async getArticleChartData() {
    return this.request<any>('/dashboard/charts/articles');
  }

  async getProductTypeChartData() {
    return this.request<any>('/dashboard/charts/product-types');
  }

  async getProductReleaseTimeline() {
    return this.request<Array<{
      id: string;
      name: string;
      type: string;
      releaseDate: string | null;
      companyName: string;
    }>>('/dashboard/product-timeline');
  }

  async getRfmTimeline() {
    return this.request<Array<{
      id: string;
      name: string;
      type: string;
      releaseDate: string | null;
      companyName: string;
    }>>('/dashboard/rfm-timeline');
  }

  async getActuatorTimeline() {
    return this.request<Array<{
      id: string;
      name: string;
      type: string;
      releaseDate: string | null;
      companyName: string;
    }>>('/dashboard/actuator-timeline');
  }

  async getSocTimeline() {
    return this.request<Array<{
      id: string;
      name: string;
      type: string;
      releaseDate: string | null;
      companyName: string;
    }>>('/dashboard/soc-timeline');
  }

  // Export
  async exportCompanies(format: 'csv' | 'json' = 'csv') {
    return this.request<string>(`/export/companies?format=${format}`);
  }

  async exportProducts(format: 'csv' | 'json' = 'csv', includeSpecs = false) {
    return this.request<string>(`/export/products?format=${format}&includeSpecs=${includeSpecs}`);
  }

  async exportArticles(format: 'csv' | 'json' = 'csv') {
    return this.request<string>(`/export/articles?format=${format}`);
  }

  // Admin
  async getCrawlTargets() {
    return this.request<any[]>('/admin/crawl-targets');
  }

  async getCrawlErrors() {
    return this.request<{ items: any[]; total: number }>('/admin/crawl-errors');
  }

  async getCrawlJobs() {
    return this.request<{ items: any[]; total: number }>('/admin/crawl-jobs');
  }

  async triggerCrawl(targetId: string) {
    return this.request<any>(`/admin/crawl-targets/${targetId}/trigger`, { 
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async addCrawlTarget(data: { domain: string; urls: string[] }) {
    return this.request<any>('/admin/crawl-targets', {
      method: 'POST',
      body: JSON.stringify({
        domain: data.domain,
        urls: data.urls,
        cronExpression: '0 0 * * *',
        enabled: true,
      }),
    });
  }

  async deleteCrawlTarget(targetId: string) {
    return this.request<void>(`/admin/crawl-targets/${targetId}`, {
      method: 'DELETE',
    });
  }

  async enableCrawlTarget(targetId: string) {
    return this.request<any>(`/admin/crawl-targets/${targetId}/enable`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async disableCrawlTarget(targetId: string) {
    return this.request<any>(`/admin/crawl-targets/${targetId}/disable`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async triggerAllCrawls() {
    return this.request<{ triggered: number; targets: string[] }>('/admin/crawl-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async getAiAnalysisStatus() {
    return this.request<{ unanalyzedCount: number }>('/admin/ai-analysis/status');
  }

  async getUnanalyzedArticles(limit: number = 50) {
    return this.request<{ articles: Array<{ id: string; title: string; content: string | null }>; count: number }>(
      `/admin/ai-analysis/unanalyzed?limit=${limit}`
    );
  }

  async updateArticleAnalysis(id: string, summary: string, category: string) {
    return this.request<{ success: boolean }>(`/admin/ai-analysis/articles/${id}`, {
      method: 'POST',
      body: JSON.stringify({ summary, category }),
    });
  }

  async runAiAnalysisAll() {
    return this.request<{ success: boolean; analyzed: number; total: number; results: Array<{ id: string; title: string; category: string }> }>(
      '/admin/ai-analysis/analyze-all',
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
  }

  // AI 사용량 추적
  async getAiUsageSummary(startDate?: string, endDate?: string) {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    const qs = params.toString();
    return this.request<{ summary: Array<{ provider: string; totalCalls: number; totalInputTokens: number; totalOutputTokens: number; totalCostUsd: number; webSearchCalls: number }> }>(
      `/admin/ai-usage/summary${qs ? `?${qs}` : ''}`
    );
  }

  async getClaudeCreditInfo() {
    return this.request<{
      apiKeyValid: boolean;
      apiKeyPrefix: string | null;
      monthlyLimitUsd: number;
      currentMonthUsageUsd: number;
      remainingUsd: number;
      remainingPct: number;
      claudeStats: {
        totalCalls: number;
        totalInputTokens: number;
        totalOutputTokens: number;
        totalCostUsd: number;
        webSearchCalls: number;
        inputCostUsd: number;
        outputCostUsd: number;
        webSearchCostUsd: number;
      };
      dailyUsage: Array<{ date: string; calls: number; costUsd: number; inputTokens: number; outputTokens: number }>;
      modelBreakdown: Array<{ model: string; calls: number; inputTokens: number; outputTokens: number; costUsd: number }>;
    }>('/admin/ai-usage/claude-credit');
  }

  async getAiUsageLogs(limit: number = 50) {
    return this.request<{ logs: Array<{ id: string; provider: string; model: string; webSearch: boolean; inputTokens: number; outputTokens: number; estimatedCostUsd: string; query: string | null; createdAt: string }> }>(
      `/admin/ai-usage/logs?limit=${limit}`
    );
  }

  // Legal Data Collection (합법적 데이터 수집)
  async collectPublicData() {
    return this.request<{
      results: Array<{
        source: string;
        success: boolean;
        count: number;
        items: Array<{
          id: string;
          source: string;
          type: string;
          title: string;
          url: string;
          metadata: Record<string, unknown>;
          collectedAt: string;
        }>;
        error?: string;
      }>;
      totalCount: number;
    }>('/legal/collect-public-data', { method: 'POST' });
  }

  async collectArxiv() {
    return this.request<any>('/legal/arxiv', { method: 'POST' });
  }

  async collectGitHub() {
    return this.request<any>('/legal/github', { method: 'POST' });
  }

  async collectSecEdgar() {
    return this.request<any>('/legal/sec-edgar', { method: 'POST' });
  }

  async collectPatents() {
    return this.request<any>('/legal/patents', { method: 'POST' });
  }

  // Text Analysis (텍스트 분석)
  async analyzeTextPreview(text: string) {
    return this.request<{
      companies: Array<{ name: string; country: string; category: string; description?: string }>;
      products: Array<{ name: string; companyName: string; type: string; releaseDate?: string; description?: string }>;
      articles: Array<{ title: string; source: string; url?: string; summary: string; category: string; productType: string }>;
      keywords: string[];
      summary: string;
    }>('/analyze/preview', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  }

  async analyzeAndSave(text: string) {
    return this.request<{
      analyzed: {
        companies: Array<{ name: string; country: string; category: string; description?: string }>;
        products: Array<{ name: string; companyName: string; type: string; releaseDate?: string; description?: string }>;
        articles: Array<{ title: string; source: string; url?: string; summary: string; category: string; productType: string }>;
        keywords: string[];
        summary: string;
      };
      saved: {
        companiesSaved: number;
        productsSaved: number;
        articlesSaved: number;
        keywordsSaved: number;
        errors: string[];
      };
    }>('/analyze/save', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  }

  // 이미 파싱된 데이터 직접 저장
  async saveAnalyzedData(data: {
    companies: Array<{ name: string; country: string; category: string; description?: string }>;
    products: Array<{ name: string; companyName: string; type: string; releaseDate?: string; description?: string; specs?: Record<string, unknown> }>;
    articles: Array<{ title: string; source: string; url?: string; summary: string; category: string; productType: string }>;
    keywords: string[];
    summary: string;
  }) {
    return this.request<{
      companiesSaved: number;
      productsSaved: number;
      articlesSaved: number;
      keywordsSaved: number;
      errors: string[];
    }>('/analyze/save-analyzed', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // 자동 AI 질의 (GPT-4o에 직접 질의하여 JSON 생성)
  async autoQuery(topic: string, customPrompt?: string) {
    return this.request<{
      companies: Array<{ name: string; country: string; category: string; description?: string }>;
      products: Array<{ name: string; companyName: string; type: string; releaseDate?: string; description?: string }>;
      articles: Array<{ title: string; source: string; url?: string; summary: string; category: string; productType: string }>;
      keywords: string[];
      summary: string;
    }>('/analyze/auto-query', {
      method: 'POST',
      body: JSON.stringify({ topic, customPrompt }),
    });
  }

  // ============================================
  // 휴머노이드 로봇 API
  // ============================================

  // 휴머노이드 로봇 목록
  async getHumanoidRobots(params?: {
    purpose?: string;
    locomotionType?: string;
    handType?: string;
    stage?: string;
    region?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }) {
    // Map frontend params to backend params
    const backendParams: Record<string, string> = {};
    if (params) {
      if (params.purpose) backendParams.purpose = params.purpose;
      if (params.locomotionType) backendParams.locomotionType = params.locomotionType;
      if (params.handType) backendParams.handType = params.handType;
      if (params.stage) backendParams.commercializationStage = params.stage; // Map stage to commercializationStage
      if (params.region) backendParams.region = params.region;
      if (params.sortBy) backendParams.sortField = params.sortBy === 'year' ? 'announcementYear' : params.sortBy;
      if (params.sortOrder) backendParams.sortDirection = params.sortOrder;
      if (params.page) backendParams.page = String(params.page);
      if (params.limit) backendParams.limit = String(params.limit);
    }
    const query = Object.keys(backendParams).length > 0 ? '?' + new URLSearchParams(backendParams).toString() : '';
    
    const response = await this.request<{ data: any[]; pagination: { total: number; page: number; limit: number } }>(`/humanoid-robots${query}`);
    
    // Transform response to expected format
    return {
      items: response.data.map((item: any) => ({
        id: item.robot.id,
        name: item.robot.name,
        companyName: item.company?.name,
        company: item.company,
        purpose: item.robot.purpose,
        locomotionType: item.robot.locomotionType,
        handType: item.robot.handType,
        stage: item.robot.commercializationStage,
        region: item.robot.region,
        announcedYear: item.robot.announcementYear,
        description: item.robot.description,
        imageUrl: item.robot.imageUrl,
        competitivenessScore: item.competitivenessScore ?? null,
      })),
      total: response.pagination.total,
      page: response.pagination.page,
      limit: response.pagination.limit,
    };
  }

  // 휴머노이드 로봇 상세
  async getHumanoidRobot(id: string) {
    const response = await this.request<any>(`/humanoid-robots/${id}`);
    
    // Transform response to expected format
    return {
      id: response.robot.id,
      name: response.robot.name,
      company: response.company,
      companyName: response.company?.name,
      purpose: response.robot.purpose,
      locomotionType: response.robot.locomotionType,
      handType: response.robot.handType,
      stage: response.robot.commercializationStage,
      region: response.robot.region,
      announcedYear: response.robot.announcementYear,
      description: response.robot.description,
      imageUrl: response.robot.imageUrl,
      bodySpec: response.bodySpec ? {
        height: parseFloat(response.bodySpec.heightCm) || null,
        weight: parseFloat(response.bodySpec.weightKg) || null,
        payload: parseFloat(response.bodySpec.payloadKg) || null,
        dof: response.bodySpec.dofCount,
        maxSpeed: parseFloat(response.bodySpec.maxSpeedMps) || null,
        operationTime: parseFloat(response.bodySpec.operationTimeHours) || null,
      } : null,
      handSpec: response.handSpec ? {
        type: response.handSpec.handType,
        fingerCount: response.handSpec.fingerCount,
        dofPerHand: response.handSpec.handDof,
        maxGripForce: parseFloat(response.handSpec.gripForceN) || null,
        maxTorque: null,
        isModular: response.handSpec.isInterchangeable,
      } : null,
      computingSpec: response.computingSpec ? {
        mainSoc: response.computingSpec.mainSoc,
        topsRange: `${response.computingSpec.topsMin}-${response.computingSpec.topsMax} TOPS`,
        architecture: response.computingSpec.architectureType,
      } : null,
      sensorSpec: response.sensorSpec,
      sensorSpecs: response.sensorSpec ? [response.sensorSpec] : [],
      powerSpec: response.powerSpec ? {
        batteryType: response.powerSpec.batteryType,
        capacity: parseFloat(response.powerSpec.capacityWh) || null,
        operationTime: parseFloat(response.powerSpec.operationTimeHours) || null,
        chargingMethod: response.powerSpec.chargingMethod,
        isSwappable: response.powerSpec.chargingMethod === 'swappable' || response.powerSpec.chargingMethod === 'both',
      } : null,
      applicationCases: (response.applicationCases || []).map((c: any) => ({
        id: c.id,
        title: c.demoEvent || c.taskDescription,
        environment: c.environmentType,
        taskType: c.taskType,
        description: c.taskDescription,
        status: c.deploymentStatus,
        demoDate: c.demoDate,
      })),
      relatedArticles: response.relatedArticles || [],
    };
  }

  // 진화 타임라인
  async getEvolutionTimeline(region?: string) {
    const qs = region ? `?region=${encodeURIComponent(region)}` : '';
    return this.request<any>(`/humanoid-robots/evolution-timeline${qs}`);
  }

  // 휴머노이드 로봇 생성
  async createHumanoidRobot(data: any) {
    return this.request<any>('/humanoid-robots', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // 휴머노이드 로봇 수정
  async updateHumanoidRobot(id: string, data: any) {
    return this.request<any>(`/humanoid-robots/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // 휴머노이드 로봇 삭제
  async deleteHumanoidRobot(id: string) {
    return this.request<void>(`/humanoid-robots/${id}`, {
      method: 'DELETE',
    });
  }

  // 세그먼트 매트릭스
  async getSegmentMatrix() {
    return this.request<{
      rows: string[];
      columns: string[];
      matrix: Record<string, Record<string, { count: number; robots: Array<{ id: string; name: string }> }>>;
      totalCount: number;
    }>('/humanoid-robots/segment-matrix');
  }

  // Hand 타입 분포
  async getHandTypeDistribution() {
    const response = await this.request<Array<{ handType: string; count: number }>>('/humanoid-robots/hand-distribution');
    const total = response.reduce((sum, item) => sum + item.count, 0);
    return {
      overall: response.map(item => ({
        handType: item.handType,
        count: item.count,
        percentage: total > 0 ? Math.round((item.count / total) * 100) : 0,
      })),
      byPurpose: {},
    };
  }

  // 레이더 차트 데이터
  async getRobotRadarData(id: string) {
    return this.request<{
      robotId: string;
      robotName: string;
      axes: Array<{ axis: string; value: number; maxValue: number }>;
    }>(`/humanoid-robots/${id}/radar`);
  }

  // ============================================
  // 인력 데이터 API
  // ============================================

  // 회사별 인력 데이터
  async getWorkforceData(companyId: string) {
    return this.request<any>(`/workforce/company/${companyId}`);
  }

  // 인력 데이터 생성/수정
  async upsertWorkforceData(companyId: string, data: any) {
    return this.request<any>(`/workforce/company/${companyId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // 탤런트 트렌드 조회
  async getTalentTrends(companyId: string) {
    return this.request<any[]>(`/workforce/company/${companyId}/trends`);
  }

  // 탤런트 트렌드 조회 (별칭)
  async getTalentTrend(companyId: string) {
    return this.getTalentTrends(companyId);
  }

  // 탤런트 트렌드 추가
  async addTalentTrend(companyId: string, data: any) {
    return this.request<any>(`/workforce/company/${companyId}/trends`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // 직무 분포
  async getJobDistribution(companyId: string) {
    return this.request<{
      companyId: string;
      distribution: Array<{ category: string; count: number; percentage: number }>;
    }>(`/workforce/company/${companyId}/job-distribution`);
  }

  // Top N 인력 비교
  async getTopWorkforceComparison(n: number = 10) {
    return this.request<{
      companies: Array<{
        companyId: string;
        companyName: string;
        totalHeadcount: number;
        roboticsHeadcount: number;
        humanoidHeadcount: number;
      }>;
    }>(`/workforce/analytics/top-comparison?n=${n}`);
  }

  // 전체 인력 트렌드
  async getOverallWorkforceTrend() {
    return this.request<{
      trends: Array<{ year: number; totalHeadcount: number; roboticsHeadcount: number }>;
    }>('/workforce/analytics/overall-trend');
  }

  // ============================================
  // 부품 API
  // ============================================

  // 부품 목록
  async getComponents(params?: {
    type?: string;
    page?: number;
    limit?: number;
  }) {
    const query = params ? '?' + new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined).map(([k, v]) => [k, String(v)])
    ).toString() : '';
    const response = await this.request<{ data: any[]; pagination: { total: number } }>(`/components${query}`);
    
    // Transform response
    return {
      items: response.data.map((item: any) => ({
        id: item.id,
        type: item.type,
        name: item.name,
        vendor: item.vendor,
        specifications: item.specifications,
      })),
      total: response.pagination.total,
    };
  }

  // 부품 상세
  async getComponent(id: string) {
    return this.request<any>(`/components/${id}`);
  }

  // 부품 상세 (별칭)
  async getComponentById(id: string) {
    return this.getComponent(id);
  }

  // 부품별 로봇 조회
  async getRobotsByComponent(componentId: string) {
    return this.request<any[]>(`/components/${componentId}/robots`);
  }

  // 연도별 로봇 조회 (타임라인 드릴다운)
  async getRobotsByYear(year: number) {
    return this.request<any[]>(`/humanoid-robots/by-year/${year}`);
  }

  // 연도 + 카테고리별 로봇 조회 (타임라인 드릴다운)
  async getRobotsByYearAndCategory(year: number, category: string) {
    return this.request<any[]>(`/humanoid-robots/by-year/${year}/${category}`);
  }

  // 휴머노이드 로봇 상세 (별칭)
  async getHumanoidRobotById(id: string) {
    return this.getHumanoidRobot(id);
  }

  // 부품 생성
  async createComponent(data: any) {
    return this.request<any>('/components', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // 부품 수정
  async updateComponent(id: string, data: any) {
    return this.request<any>(`/components/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // 부품 삭제
  async deleteComponent(id: string) {
    return this.request<void>(`/components/${id}`, {
      method: 'DELETE',
    });
  }

  // 로봇-부품 연결
  async linkRobotComponent(robotId: string, componentId: string, location?: string) {
    return this.request<any>('/components/robot-link', {
      method: 'POST',
      body: JSON.stringify({ robotId, componentId, location }),
    });
  }

  // 로봇-부품 연결 해제
  async unlinkRobotComponent(robotId: string, componentId: string) {
    return this.request<void>(`/components/robot-link/${robotId}/${componentId}`, {
      method: 'DELETE',
    });
  }

  // 토크 밀도 차트 데이터
  async getTorqueDensityChart() {
    return this.request<{
      data: Array<{
        id: string;
        name: string;
        company: string;
        torqueDensity: number;
        weight: number;
      }>;
    }>('/components/analytics/torque-density');
  }

  // SoC 성능 맵 scatter 데이터
  async getSocScatterData() {
    return this.request<{
      data: Array<{
        id: string;
        name: string;
        vendor: string;
        x: number;
        y: number;
        specifications: Record<string, unknown>;
      }>;
    }>('/components/analytics/soc-scatter');
  }

  // TOPS 타임라인
  async getTopsTimeline() {
    return this.request<{
      data: Array<{
        year: number;
        avgTops: number;
        maxTops: number;
        components: Array<{ id: string; name: string; tops: number }>;
      }>;
    }>('/components/analytics/tops-timeline');
  }

  // 공개 사양 범위 막대 (액추에이터 사양, 핸드는 참고)
  async getSpecRanges() {
    return this.request<SpecRangeResponse>('/components/analytics/spec-ranges');
  }

  // ============================================
  // 적용 사례 API
  // ============================================

  // 적용 사례 목록
  async getApplicationCases(params?: {
    environment?: string;
    taskType?: string;
    deploymentStatus?: string;
    page?: number;
    limit?: number;
  }) {
    const query = params ? '?' + new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined).map(([k, v]) => [k, String(v)])
    ).toString() : '';
    const response = await this.request<{ data: any[]; pagination: { total: number } }>(`/application-cases${query}`);
    
    // Transform response
    return {
      items: response.data.map((item: any) => ({
        id: item.case.id,
        robotId: item.case.robotId,
        robotName: item.robot?.name,
        companyName: item.company?.name,
        environment: item.case.environmentType,
        taskType: item.case.taskType,
        description: item.case.taskDescription,
        deploymentStatus: item.case.deploymentStatus,
        demoEvent: item.case.demoEvent,
        demoDate: item.case.demoDate,
      })),
      total: response.pagination.total,
    };
  }

  // 적용 사례 상세
  async getApplicationCase(id: string) {
    return this.request<any>(`/application-cases/${id}`);
  }

  // 적용 사례 생성
  async createApplicationCase(data: any) {
    return this.request<any>('/application-cases', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // 적용 사례 수정
  async updateApplicationCase(id: string, data: any) {
    return this.request<any>(`/application-cases/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // 적용 사례 삭제
  async deleteApplicationCase(id: string) {
    return this.request<void>(`/application-cases/${id}`, {
      method: 'DELETE',
    });
  }

  // 환경-작업 매트릭스
  async getEnvironmentTaskMatrix() {
    return this.request<{
      rows: string[];
      columns: string[];
      matrix: Record<string, Record<string, { count: number; robots: string[] }>>;
    }>('/application-cases/matrix');
  }

  // 배포 상태 분포
  async getDeploymentStatusDistribution() {
    return this.request<{
      distribution: Array<{ status: string; count: number; percentage: number }>;
    }>('/application-cases/deployment-distribution');
  }

  // 시연 타임라인
  async getDemoTimeline(params?: { year?: number }) {
    const query = params?.year ? `?year=${params.year}` : '';
    return this.request<{
      events: Array<{
        id: string;
        title: string;
        robotName: string;
        companyName: string;
        eventDate: string;
        location: string;
        description: string;
      }>;
    }>(`/application-cases/timeline${query}`);
  }

  // ============================================
  // 기사 분석 API
  // ============================================

  // 기사 분석 (AI 요약 + 메타데이터 추출)
  async analyzeArticle(content: string, model: 'gpt-4o' | 'claude' = 'gpt-4o') {
    const response = await this.request<{
      isDuplicate: boolean;
      existingId?: string;
      message?: string;
      analysis?: {
        summary: string;
        keyPoints: string[];
        mentionedCompanies: Array<{
          mentionedName: string;
          matchedEntity: { id: string; name: string };
          confidence: number;
        }>;
        mentionedRobots: Array<{
          mentionedName: string;
          matchedEntity: { id: string; name: string };
          confidence: number;
        }>;
        extractedTechnologies: string[];
        marketInsights: string[];
        keywords: Array<{ term: string; relevance: number }>;
      };
    }>('/article-analyzer/analyze', {
      method: 'POST',
      body: JSON.stringify({ content, model }),
    });

    // Transform response to expected format
    if (response.isDuplicate) {
      return {
        isDuplicate: true,
        duplicateArticleId: response.existingId,
        summary: '',
        metadata: { companies: [], products: [], technologies: [], insights: [] },
        suggestedTags: [],
        contentHash: '',
      };
    }

    const analysis = response.analysis;
    return {
      isDuplicate: false,
      summary: analysis?.summary || '',
      metadata: {
        companies: analysis?.mentionedCompanies?.map(c => c.matchedEntity.name) || [],
        products: analysis?.mentionedRobots?.map(r => r.matchedEntity.name) || [],
        technologies: analysis?.extractedTechnologies || [],
        insights: analysis?.marketInsights || [],
      },
      suggestedTags: [
        ...(analysis?.mentionedRobots?.map(r => ({
          type: 'robot' as const,
          id: r.matchedEntity.id,
          name: r.matchedEntity.name,
          confidence: r.confidence,
        })) || []),
        ...(analysis?.mentionedCompanies?.map(c => ({
          type: 'company' as const,
          id: c.matchedEntity.id,
          name: c.matchedEntity.name,
          confidence: c.confidence,
        })) || []),
      ],
      contentHash: '',
    };
  }

  // 분석된 기사 메타데이터 저장 (원문 저장 안함)
  async saveAnalyzedArticle(data: {
    title: string;
    summary: string;
    metadata: any;
    robotTags: string[];
    companyTags: string[];
  }) {
    return this.request<any>('/article-analyzer/submit', {
      method: 'POST',
      body: JSON.stringify({
        title: data.title,
        summary: data.summary,
        extractedMetadata: data.metadata,
        confirmedRobotIds: data.robotTags,
        confirmedCompanyIds: data.companyTags,
      }),
    });
  }

  // 중복 검사
  async checkDuplicate(content: string) {
    return this.request<{
      isDuplicate: boolean;
      duplicateArticleId?: string;
      similarity?: number;
    }>('/article-analyzer/check-duplicate', {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  }

  // 로봇별 기사 조회
  async getArticlesByRobot(robotId: string) {
    return this.request<{ items: any[]; total: number }>(`/article-analyzer/robot/${robotId}`);
  }

  // 회사별 기사 조회
  async getArticlesByCompany(companyId: string) {
    return this.request<{ items: any[]; total: number }>(`/article-analyzer/company/${companyId}`);
  }

  // ============================================
  // PPT 생성 API
  // ============================================

  // PPT 템플릿 목록
  async getPPTTemplates() {
    return this.request<Array<{ id: string; name: string; description: string }>>('/export/ppt/templates');
  }

  // PPT 슬라이드 생성
  async generatePPTSlides(options: {
    template: string;
    theme: string;
    title: string;
    subtitle?: string;
    companyIds?: string[];
    robotIds?: string[];
    includeCharts?: boolean;
    includeTables?: boolean;
  }) {
    return this.request<{
      slides: Array<{
        id: string;
        title: string;
        subtitle?: string;
        contents: Array<{
          type: string;
          title?: string;
          content?: any;
        }>;
      }>;
      metadata: {
        template: string;
        theme: string;
        generatedAt: string;
        slideCount: number;
      };
    }>('/export/ppt/generate', {
      method: 'POST',
      body: JSON.stringify(options),
    });
  }

  async downloadPPTX(options: {
    template: string;
    theme: string;
    title: string;
    subtitle?: string;
    companyIds?: string[];
    robotIds?: string[];
    includeAICommentary?: boolean;
  }): Promise<void> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = this.getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await fetch(`${API_BASE}/export/ppt/download`, {
      method: 'POST',
      headers,
      body: JSON.stringify(options),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || 'PPT 생성에 실패했습니다.');
    }

    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition');
    const filenameMatch = disposition?.match(/filename="(.+?)"/);
    const filename = filenameMatch?.[1] || 'HRI_Report.pptx';

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ============================================
  // 키워드 분석 API
  // ============================================

  // Top 키워드 분석 데이터
  async getKeywordAnalytics(params?: {
    limit?: number;
    category?: string;
    sortBy?: 'count' | 'growth' | 'coverage';
  }) {
    const query = params ? '?' + new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined).map(([k, v]) => [k, String(v)])
    ).toString() : '';
    return this.request<Array<{
      id: string;
      term: string;
      language: string;
      category: string | null;
      totalCount: number;
      recentCount3m: number;
      recentCount6m: number;
      recentCount12m: number;
      relatedCompanies: number;
      relatedProducts: number;
      relatedArticles: number;
      relatedCases: number;
      growthRate3m: number;
      growthRate6m: number;
      growthRate12m: number;
      peakMonth: string | null;
      trendStatus: 'rising_star' | 'big_stable' | 'niche' | 'declining';
    }>>(`/keywords/analytics/top${query}`);
  }

  // 키워드 포지션 맵 데이터 (2D 산점도)
  async getKeywordPositionMap() {
    return this.request<{
      keywords: Array<{
        id: string;
        term: string;
        category: string | null;
        x: number;
        y: number;
        quadrant: 'rising_star' | 'big_stable' | 'niche' | 'declining';
      }>;
    }>('/keywords/analytics/position-map');
  }

  // 월간 키워드 브리프
  async getKeywordBrief() {
    return this.request<{
      period: string;
      risingKeywords: Array<{ term: string; growthRate: number }>;
      decliningKeywords: Array<{ term: string; growthRate: number }>;
      broadestKeywords: Array<{ term: string; coverage: number }>;
      summary: string;
      generatedAt: string;
    }>('/keywords/analytics/brief');
  }

  // 키워드 트렌드 라인 (선택한 키워드들의 월별 추이)
  async getKeywordTrendLines(keywordIds: string[]) {
    const ids = keywordIds.join(',');
    return this.request<{
      months: string[];
      series: Array<{ keywordId: string; term: string; data: number[] }>;
    }>(`/keywords/analytics/trend-lines?ids=${encodeURIComponent(ids)}`);
  }

  // 키워드 상세 인사이트
  async getKeywordInsight(keywordId: string) {
    return this.request<{
      keyword: {
        id: string;
        term: string;
        language: string;
        category: string | null;
        totalCount: number;
        recentCount3m: number;
        growthRate3m: number;
        trendStatus: string;
      };
      trendData: Array<{ month: string; year: number; count: number }>;
      topCompanies: Array<{ id: string; name: string; articleCount: number }>;
      topProducts: Array<{ id: string; name: string; articleCount: number }>;
      topCases: Array<{ id: string; robotName: string; environment: string; task: string }>;
      description: string;
      aiComment: string;
    }>(`/keywords/analytics/${keywordId}`);
  }
  // ============================================
  // 분석 파이프라인 API
  // ============================================

  async parseArticle(
    text: string | undefined,
    lang?: string,
    options?: Record<string, boolean>,
    imageBase64?: string
  ) {
    return this.request<{
      runId: string;
      result: {
        companies: Array<{ name: string; type: string; confidence: number; context: string }>;
        products: Array<{ name: string; type: string; confidence: number; context: string }>;
        components: Array<{ name: string; type: string; confidence: number; context: string }>;
        applications: Array<{ name: string; type: string; confidence: number; context: string }>;
        keywords: Array<{ term: string; relevance: number }>;
        summary: string;
        detectedLanguage: string;
      };
      extractedText?: string;
    }>('/analysis/parse', {
      method: 'POST',
      body: JSON.stringify({ text, lang, options, imageBase64 }),
    });
  }

  async linkEntities(entities: Array<{ name: string; type: string; confidence: number; context: string }>) {
    return this.request<{
      candidates: Record<string, Array<{
        entityId: string;
        entityName: string;
        entityType: string;
        similarityScore: number;
        isAutoRecommended: boolean;
      }>>;
      unmatched: Array<{ name: string; type: string }>;
    }>('/analysis/link', {
      method: 'POST',
      body: JSON.stringify({ entities }),
    });
  }

  async confirmEntityLinks(data: {
    links: Array<{ parsedName: string; linkedEntityId: string }>;
    newEntities: Array<{ name: string; type: string; metadata?: Record<string, unknown> }>;
  }) {
    return this.request<{ linkedCount: number; createdCount: number }>('/analysis/link/confirm', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async validateEntity(entityType: string, data: Record<string, unknown>) {
    return this.request<{
      isValid: boolean;
      errors: Array<{ field: string; value: unknown; rule: string; message: string }>;
      warnings: Array<{ field: string; value: unknown; rule: string; message: string }>;
    }>('/analysis/validate', {
      method: 'POST',
      body: JSON.stringify({ entityType, data }),
    });
  }

  async saveAnalysis(data: {
    title: string;
    publishedAt?: string;
    url?: string;
    source?: string;
    summary: string;
    contentHash: string;
    language?: string;
    linkedCompanyIds: string[];
    linkedRobotIds: string[];
    linkedComponentIds: string[];
    linkedApplicationIds: string[];
    keywords: Array<{ term: string; relevance: number }>;
  }) {
    return this.request<{
      articleId: string;
      linkedEntities: { companies: number; robots: number; components: number; applications: number; keywords: number };
      isNew: boolean;
    }>('/analysis/save', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async aiSearch(request: AIAgentInput) {
    return this.request<AnalysisResult>('/analysis/ai-search', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  // ============================================
  // 경영진 대시보드 API
  // ============================================

  private buildFilterQuery(filters?: GlobalFilterParams): string {
    if (!filters) return '';
    const params = new URLSearchParams();
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.regions?.length) params.set('region', filters.regions.join(','));
    if (filters.segments?.length) params.set('segment', filters.segments.join(','));
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  async getSegmentHeatmap(filters?: GlobalFilterParams) { return this.request<any>(`/executive/segment-heatmap${this.buildFilterQuery(filters)}`); }
  async getSegmentHeatmapRobots(env: string, locomotion: string) { return this.request<any>(`/executive/segment-heatmap/${env}/${locomotion}/robots`); }
  async getCommercializationAnalysis(filters?: GlobalFilterParams) { return this.request<any>(`/executive/commercialization${this.buildFilterQuery(filters)}`); }
  async getPlayerExpansion(companyIds?: string[], filters?: GlobalFilterParams) {
    const qs = this.buildFilterQuery(filters);
    const sep = qs ? '&' : '?';
    const companyParam = companyIds?.length ? `${qs ? sep : '?'}companyIds=${companyIds.join(',')}` : '';
    return this.request<any>(`/executive/player-expansion${qs}${companyParam}`);
  }
  async getPricePerformanceTrend(filters?: GlobalFilterParams) { return this.request<any>(`/executive/price-performance${this.buildFilterQuery(filters)}`); }
  async getComponentTrendData(filters?: GlobalFilterParams) { return this.request<any>(`/executive/component-trend${this.buildFilterQuery(filters)}`); }
  async getKeywordPositionMapData(filters?: GlobalFilterParams) { return this.request<any>(`/executive/keyword-position${this.buildFilterQuery(filters)}`); }
  async getIndustryAdoption(filters?: GlobalFilterParams) { return this.request<any>(`/executive/industry-adoption${this.buildFilterQuery(filters)}`); }
  async getRegionalCompetition(filters?: GlobalFilterParams) { return this.request<any>(`/executive/regional-competition${this.buildFilterQuery(filters)}`); }
  async getTechAxisData(filters?: GlobalFilterParams) { return this.request<any>(`/executive/tech-axis${this.buildFilterQuery(filters)}`); }
  async getTopEventsData(period: string = 'month', filters?: GlobalFilterParams) {
    const qs = this.buildFilterQuery(filters);
    const sep = qs ? '&' : '?';
    return this.request<any>(`/executive/top-events${qs}${sep}period=${period}`);
  }
  async getExecutiveOverview(filters?: GlobalFilterParams) { return this.request<any>(`/executive/overview${this.buildFilterQuery(filters)}`); }
  async getExecutiveTimelineTrend(filters?: GlobalFilterParams) { return this.request<any>(`/executive/timeline-trend${this.buildFilterQuery(filters)}`); }
  async getExecutiveTalentProductScatter(filters?: GlobalFilterParams) { return this.request<any>(`/executive/talent-product-scatter${this.buildFilterQuery(filters)}`); }
  async getExecutiveMarketForecast(filters?: GlobalFilterParams) { return this.request<any>(`/executive/market-forecast${this.buildFilterQuery(filters)}`); }
  async getExecutiveRegionalShare(filters?: GlobalFilterParams) { return this.request<any>(`/executive/regional-share${this.buildFilterQuery(filters)}`); }
  async getExecutiveWorkforceComparison(filters?: GlobalFilterParams) { return this.request<any>(`/executive/workforce-comparison${this.buildFilterQuery(filters)}`); }
  async getExecutiveInvestmentFlow(filters?: GlobalFilterParams) { return this.request<any>(`/executive/investment-flow${this.buildFilterQuery(filters)}`); }
  async getExecutiveInsightHub(filters?: GlobalFilterParams) { return this.request<any>(`/executive/insight-hub${this.buildFilterQuery(filters)}`); }
  async getInsightCards() { return this.request<any>('/insights/cards'); }
  async generateMonthlyBrief() { return this.request<any>('/insights/monthly-brief', { method: 'POST' }); }

  // ── Event calendar refresh (Claude + web_search via backend) ──
  async refreshEvents(): Promise<{ events: unknown[]; cached: boolean; count: number }> {
    return this.request('/events/refresh', { method: 'POST' });
  }

  // ── 휴머노이드 동향 대시보드 ──
  async getHumanoidTrendPocScores() { return this.request<any>('/humanoid-trend/poc-scores'); }
  async getHumanoidTrendRfmScores() { return this.request<any>('/humanoid-trend/rfm-scores'); }
  async getHumanoidTrendRfmCompanyRadar() { return this.request<any>('/humanoid-trend/rfm-company-radar'); }
  async getHumanoidTrendPositioning(chartType: string) { return this.request<any>(`/humanoid-trend/positioning/${chartType}`); }
  async getHumanoidTrendBarSpecs() { return this.request<any>('/humanoid-trend/bar-specs'); }

  // Admin CRUD — PoC Scores
  async createPocScore(data: any) { return this.request<any>('/humanoid-trend/poc-scores', { method: 'POST', body: JSON.stringify(data) }); }
  async updatePocScore(id: string, data: any) { return this.request<any>(`/humanoid-trend/poc-scores/${id}`, { method: 'PUT', body: JSON.stringify(data) }); }
  async deletePocScore(id: string) { return this.request<void>(`/humanoid-trend/poc-scores/${id}`, { method: 'DELETE' }); }

  // Admin CRUD — RFM Scores
  async createRfmScore(data: any) { return this.request<any>('/humanoid-trend/rfm-scores', { method: 'POST', body: JSON.stringify(data) }); }
  async updateRfmScore(id: string, data: any) { return this.request<any>(`/humanoid-trend/rfm-scores/${id}`, { method: 'PUT', body: JSON.stringify(data) }); }
  async deleteRfmScore(id: string) { return this.request<void>(`/humanoid-trend/rfm-scores/${id}`, { method: 'DELETE' }); }

  // Admin CRUD — Positioning Data
  async createPositioningData(data: any) { return this.request<any>('/humanoid-trend/positioning', { method: 'POST', body: JSON.stringify(data) }); }
  async updatePositioningData(id: string, data: any) { return this.request<any>(`/humanoid-trend/positioning/${id}`, { method: 'PUT', body: JSON.stringify(data) }); }
  async deletePositioningData(id: string) { return this.request<void>(`/humanoid-trend/positioning/${id}`, { method: 'DELETE' }); }

  // Scoring Pipeline — Rubric
  async getScoringRubricPoc() { return this.request<any>('/scoring-pipeline/rubric/poc'); }
  async getScoringRubricRfm() { return this.request<any>('/scoring-pipeline/rubric/rfm'); }
  async getScoringRubricPositioning() { return this.request<any>('/scoring-pipeline/rubric/positioning'); }

  // Scoring Pipeline — Execution
  async runScoringPipeline() { return this.request<any>('/scoring-pipeline/run', { method: 'POST' }); }
  async runScoringPipelineForRobot(robotId: string) { return this.request<any>(`/scoring-pipeline/run/${robotId}`, { method: 'POST' }); }
  async getScoringPipelineStatus() { return this.request<any>('/scoring-pipeline/status'); }

  // DB 마이그레이션
  async runMigration() { return this.request<any>('/admin/migrate', { method: 'POST' }); }

  // PPT Export
  async exportHumanoidTrendPpt(options: { theme: string; chartImages?: string[] }): Promise<Blob> {
    const token = this.getToken();
    const res = await fetch(`${API_BASE}/humanoid-trend/export-ppt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(options),
    });
    if (!res.ok) throw new Error('PPT 생성 실패');
    return res.blob();
  }

  // ── Data Generator: AI 배치 데이터 생성 ──

  async getDataGeneratorTopics() {
    return this.request<Array<{ query: string; targetTypes: string[]; region?: string }>>('/admin/data-generator/topics');
  }

  async generateDataForTopic(data: { query: string; targetTypes?: string[]; region?: string; provider?: 'chatgpt' | 'claude'; webSearch?: boolean }) {
    return this.request<{
      topic: string; provider: string;
      companiesSaved: number; productsSaved: number; articlesSaved: number; keywordsSaved: number;
      errors: string[];
    }>('/admin/data-generator/generate', { method: 'POST', body: JSON.stringify(data) });
  }

  async startDataBatch(
    provider: 'chatgpt' | 'claude' = 'claude',
    webSearch: boolean = false,
    mode: 'confirmed' | 'forecast' = 'confirmed'
  ) {
    return this.request<{ jobId: string }>(
      '/admin/data-generator/batch',
      { method: 'POST', body: JSON.stringify({ provider, webSearch, mode }) }
    );
  }

  async getDataBatchStatus(jobId: string) {
    return this.request<{
      id: string;
      status: 'pending' | 'running' | 'completed' | 'failed';
      provider: string;
      webSearch: boolean;
      totalTopics: number;
      completed: number;
      failed: number;
      currentTopicIndex: number | null;
      currentTopicLabel: string | null;
      currentStep: string | null;
      results: Array<{
        topic: string; provider: string;
        companiesSaved: number; productsSaved: number; articlesSaved: number; keywordsSaved: number;
        companyNames?: string[]; productNames?: string[]; articleTitles?: string[]; keywordTerms?: string[];
        errors: string[];
      }>;
      error: string | null;
      startedAt: string | null;
      finishedAt: string | null;
      createdAt: string;
      updatedAt: string;
    }>(`/admin/data-generator/batch/status/${encodeURIComponent(jobId)}`);
  }

  // ── War Room — Dashboard ──

  async getWarRoomDashboard(lgRobotId: string) {
    return this.request<any>(`/war-room/dashboard?lgRobotId=${encodeURIComponent(lgRobotId)}`);
  }

  async getWarRoomLgRobots() {
    return this.request<any>('/war-room/lg-robots');
  }

  // ── War Room — Competitive ──

  async getWarRoomGapAnalysis(robotId: string, competitorIds?: string[]) {
    const qs = competitorIds?.length ? `?competitor_ids=${competitorIds.join(',')}` : '';
    return this.request<any>(`/war-room/competitive/${encodeURIComponent(robotId)}${qs}`);
  }

  async getWarRoomCompetitiveOverlay(robotId: string, competitorIds?: string[]) {
    const qs = competitorIds?.length ? `?competitor_ids=${competitorIds.join(',')}` : '';
    return this.request<any>(`/war-room/competitive/${encodeURIComponent(robotId)}/overlay${qs}`);
  }

  async getWarRoomAvailableCompetitors(robotId: string) {
    return this.request<any>(`/war-room/competitive/${encodeURIComponent(robotId)}/available-competitors`);
  }

  // ── War Room — Score History ──

  async getWarRoomScoreHistory(robotIds: string[], months?: number) {
    const params = new URLSearchParams();
    params.set('robot_ids', robotIds.join(','));
    if (months !== undefined) params.set('months', String(months));
    return this.request<any>(`/war-room/score-history?${params.toString()}`);
  }

  // ── War Room — Alerts ──

  async getWarRoomAlerts(filters?: { type?: string; is_read?: string }) {
    const params = new URLSearchParams();
    if (filters?.type) params.set('type', filters.type);
    if (filters?.is_read) params.set('is_read', filters.is_read);
    const qs = params.toString();
    return this.request<any>(`/war-room/alerts${qs ? `?${qs}` : ''}`);
  }

  async markWarRoomAlertRead(alertId: string, userId?: string) {
    return this.request<any>(`/war-room/alerts/${encodeURIComponent(alertId)}/read`, {
      method: 'PUT',
      body: userId ? JSON.stringify({ userId }) : undefined,
    });
  }

  // ── War Room — CLOiD Management ──

  async getWarRoomLgRobotsManagement() {
    return this.request<any>('/war-room/lg-robots');
  }

  async createWarRoomLgRobot(data: any) {
    return this.request<any>('/war-room/lg-robots', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateWarRoomLgRobotSpecs(robotId: string, specs: any) {
    return this.request<any>(`/war-room/lg-robots/${encodeURIComponent(robotId)}/specs`, {
      method: 'PUT',
      body: JSON.stringify(specs),
    });
  }

  async getWarRoomLgRobotHistory(robotId: string) {
    return this.request<any>(`/war-room/lg-robots/${encodeURIComponent(robotId)}/history`);
  }

  // ── War Room — Partners (Phase 4) ──

  async getWarRoomPartners(filters?: { category?: string; sub_category?: string; country?: string }) {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.sub_category) params.set('sub_category', filters.sub_category);
    if (filters?.country) params.set('country', filters.country);
    const qs = params.toString();
    return this.request<any>(`/war-room/partners${qs ? `?${qs}` : ''}`);
  }

  async getWarRoomPartner(id: string) {
    return this.request<any>(`/war-room/partners/${encodeURIComponent(id)}`);
  }

  async getWarRoomPartnerAdoptions() {
    return this.request<any>('/war-room/partner-adoptions');
  }

  // ── War Room — Domains (Phase 4) ──

  async getWarRoomDomains() {
    return this.request<any>('/war-room/domains');
  }

  async getWarRoomDomain(id: string) {
    return this.request<any>(`/war-room/domains/${encodeURIComponent(id)}`);
  }

  async getWarRoomDomainRobotFit() {
    return this.request<any>('/war-room/domain-robot-fit');
  }

  // ── War Room — Scenarios (Phase 4) ──

  async getWarRoomScenarios(userId?: string) {
    const params = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return this.request<any>(`/war-room/scenarios${params}`);
  }

  async createWarRoomScenario(data: any) {
    return this.request<any>('/war-room/scenarios', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteWarRoomScenario(id: string, userId?: string, userRole?: string) {
    const params = new URLSearchParams();
    if (userId) params.set('userId', userId);
    if (userRole) params.set('userRole', userRole);
    const qs = params.toString();
    return this.request<any>(`/war-room/scenarios/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`, {
      method: 'DELETE',
    });
  }

  // ── War Room — Goals (Phase 4) ──

  async getWarRoomGoals() {
    return this.request<any>('/war-room/goals');
  }

  async createWarRoomGoal(data: any) {
    return this.request<any>('/war-room/goals', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateWarRoomGoal(id: string, data: any) {
    return this.request<any>(`/war-room/goals/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ── War Room — Investment Priority (Phase 4) ──

  async getWarRoomInvestmentPriority() {
    return this.request<any>('/war-room/investment-priority');
  }

  // ── Vision Cost ──

  async getVisionBomParts() {
    return this.request<any[]>('/vision-cost/bom-parts');
  }

  async getVisionRobotCosts() {
    return this.request<any[]>('/vision-cost/robot-costs');
  }

  async getVisionBubbleChart() {
    return this.request<any>('/vision-cost/bubble-chart');
  }

  async createVisionRobotCost(data: any) {
    return this.request<any>('/vision-cost/robot-costs', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateVisionRobotCost(id: string, data: any) {
    return this.request<any>(`/vision-cost/robot-costs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteVisionRobotCost(id: string) {
    return this.request<void>(`/vision-cost/robot-costs/${id}`, {
      method: 'DELETE',
    });
  }

  // ── CI Update System ──

  async getCiMatrix(): Promise<CiMatrixData> {
    return this.request('/ci-update/matrix');
  }

  async getCiCompetitors(): Promise<CiCompetitor[]> {
    return this.request('/ci-update/competitors');
  }

  async addCiCompetitor(data: CiNewCompetitorRequest): Promise<CiCompetitor> {
    return this.request('/ci-update/competitors', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateCiValue(valueId: string, data: CiValueUpdateRequest): Promise<{ success: boolean }> {
    return this.request(`/ci-update/values/${valueId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async upsertCiValue(data: {
    competitorId: string;
    itemId: string;
    value: string;
    confidence: string;
    source?: string;
    sourceUrl?: string;
    sourceDate?: string;
    changedBy?: string;
  }): Promise<{ success: boolean }> {
    return this.request('/ci-update/values/upsert', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getCiValueHistory(valueId: string): Promise<CiValueHistoryEntry[]> {
    return this.request(`/ci-update/values/${valueId}/history`);
  }

  async getCiFreshness(): Promise<CiFreshnessSummary[]> {
    return this.request('/ci-update/freshness');
  }

  async verifyCiFreshness(layerId: string, competitorId: string): Promise<{ success: boolean }> {
    return this.request('/ci-update/freshness/verify', {
      method: 'POST',
      body: JSON.stringify({ layerId, competitorId }),
    });
  }

  async getCiStaging(): Promise<CiStagingEntry[]> {
    return this.request('/ci-update/staging');
  }

  async createCiStaging(data: { updateType: string; payload: unknown; sourceChannel: string }): Promise<{ success: boolean }> {
    return this.request('/ci-update/staging', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async approveCiStaging(stagingId: string, reviewedBy?: string): Promise<{ success: boolean }> {
    return this.request(`/ci-update/staging/${stagingId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ reviewedBy }),
    });
  }

  async dismissCiStaging(stagingId: string, reviewedBy?: string): Promise<{ success: boolean }> {
    return this.request(`/ci-update/staging/${stagingId}/dismiss`, {
      method: 'POST',
      body: JSON.stringify({ reviewedBy }),
    });
  }

  async getCiMonitorAlerts(status?: string): Promise<CiMonitorAlert[]> {
    const params = status ? `?status=${status}` : '';
    return this.request(`/ci-update/monitor-alerts${params}`);
  }

  async createCiMonitorAlert(data: {
    sourceName: string;
    sourceUrl: string;
    headline: string;
    summary?: string;
    competitorId?: string;
    layerId?: string;
  }): Promise<{ success: boolean }> {
    return this.request('/ci-update/monitor-alerts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async reviewCiMonitorAlert(alertId: string, status: string, reviewedBy?: string): Promise<{ success: boolean }> {
    return this.request(`/ci-update/monitor-alerts/${alertId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewedBy }),
    });
  }

  // ── Benchmark ──

  async getBenchmarkData(): Promise<BenchmarkData> {
    return this.request('/ci-update/benchmark');
  }

  async updateBenchmarkScore(competitorId: string, axisKey: string, currentScore: number, targetScore: number): Promise<{ success: boolean }> {
    return this.request(`/ci-update/benchmark/scores/${competitorId}`, {
      method: 'PUT',
      body: JSON.stringify({ axisKey, currentScore, targetScore }),
    });
  }

  // ── Hand Benchmark ──

  async getHandBenchmarkData(): Promise<HandBenchmarkData> {
    return this.request('/ci-update/hand-benchmark');
  }

  async updateHandBenchmarkScore(competitorId: string, axisKey: string, currentScore: number, targetScore: number): Promise<{ success: boolean }> {
    return this.request(`/ci-update/hand-benchmark/scores/${competitorId}`, {
      method: 'PUT',
      body: JSON.stringify({ axisKey, currentScore, targetScore }),
    });
  }

  // ── Strategic Intelligence ──

  async getDataAudit(): Promise<any> {
    return this.request('/war-room/data-audit');
  }

  async runDataAudit(): Promise<any> {
    return this.request('/war-room/data-audit/run', { method: 'POST' });
  }

  async getDataAuditRobot(robotId: string): Promise<any> {
    return this.request(`/war-room/data-audit/robot/${robotId}`);
  }

  async getStrategicBriefing(robotId: string): Promise<any> {
    return this.request(`/war-room/strategic-briefing/${robotId}`);
  }

  async generateStrategicBriefing(robotId: string): Promise<any> {
    return this.request(`/war-room/strategic-briefing/${robotId}/generate`, { method: 'POST' });
  }

  async getStrategicBriefingHistory(robotId: string): Promise<any[]> {
    return this.request(`/war-room/strategic-briefing/${robotId}/history`);
  }

  async getSchedulerStatus(): Promise<any> {
    return this.request('/war-room/scheduler/status');
  }

  async triggerScheduledTask(taskName: string): Promise<any> {
    return this.request(`/war-room/scheduler/${taskName}/trigger`, { method: 'POST' });
  }

  async getPipelineHistory(): Promise<any[]> {
    return this.request('/war-room/pipeline-history');
  }

  async getAiBudget(): Promise<{ currentCostUsd: number; limitUsd: number }> {
    return this.request('/war-room/ai-budget');
  }

  compliance = {
    getDashboard: () => this.request<any>('/compliance/dashboard'),

    getRegulations: (params?: { category?: string; region?: string; status?: string; lgImpact?: string; search?: string; limit?: number; offset?: number }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) searchParams.set(key, String(value));
        });
      }
      const qs = searchParams.toString();
      return this.request<{ items: any[]; total: number }>(`/compliance/regulations${qs ? `?${qs}` : ''}`);
    },

    getRegulation: (id: string) => this.request<any>(`/compliance/regulations/${id}`),
    createRegulation: (data: any) => this.request<any>('/compliance/regulations', { method: 'POST', body: JSON.stringify(data) }),
    updateRegulation: (id: string, data: any) => this.request<any>(`/compliance/regulations/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteRegulation: (id: string) => this.request<any>(`/compliance/regulations/${id}`, { method: 'DELETE' }),

    getUpdates: (params?: { category?: string; region?: string; lgImpact?: string; isRead?: string; updateType?: string; limit?: number; offset?: number }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) searchParams.set(key, String(value));
        });
      }
      const qs = searchParams.toString();
      return this.request<{ items: any[]; total: number; unread: number }>(`/compliance/updates${qs ? `?${qs}` : ''}`);
    },

    createUpdate: (data: any) => this.request<any>('/compliance/updates', { method: 'POST', body: JSON.stringify(data) }),
    markUpdatesRead: (ids: string[]) => this.request<any>('/compliance/updates/mark-read', { method: 'POST', body: JSON.stringify({ ids }) }),
    markAllUpdatesRead: () => this.request<any>('/compliance/updates/mark-all-read', { method: 'POST' }),

    getChecklist: (params?: { category?: string; region?: string; status?: string; priority?: string }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) searchParams.set(key, String(value));
        });
      }
      const qs = searchParams.toString();
      return this.request<any[]>(`/compliance/checklist${qs ? `?${qs}` : ''}`);
    },

    getChecklistStats: () => this.request<any[]>('/compliance/checklist/stats'),
    createChecklistItem: (data: any) => this.request<any>('/compliance/checklist', { method: 'POST', body: JSON.stringify(data) }),
    updateChecklistItem: (id: string, data: any) => this.request<any>(`/compliance/checklist/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteChecklistItem: (id: string) => this.request<any>(`/compliance/checklist/${id}`, { method: 'DELETE' }),

    // Progress Logs
    getProgressLogs: (checklistItemId: string) => this.request<any[]>(`/compliance/checklist/${checklistItemId}/progress-logs`),
    addProgressLog: (checklistItemId: string, data: { content: string; progressPct?: number; status?: string; author?: string }) =>
      this.request<any>(`/compliance/checklist/${checklistItemId}/progress-logs`, { method: 'POST', body: JSON.stringify(data) }),
    deleteProgressLog: (logId: string) => this.request<any>(`/compliance/progress-logs/${logId}`, { method: 'DELETE' }),
    getOverallProgress: () => this.request<any>('/compliance/checklist/overall-progress'),

    getSources: () => this.request<any[]>('/compliance/sources'),
    createSource: (data: any) => this.request<any>('/compliance/sources', { method: 'POST', body: JSON.stringify(data) }),
    updateSource: (id: string, data: any) => this.request<any>(`/compliance/sources/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteSource: (id: string) => this.request<any>(`/compliance/sources/${id}`, { method: 'DELETE' }),
  };

  // Regulatory Documents
  regulatoryDocuments = {
    list: (params?: { category?: string; region?: string; search?: string; regulationId?: string; limit?: number; offset?: number }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') searchParams.set(k, String(v)); });
      }
      const qs = searchParams.toString();
      return this.request<{ items: any[]; total: number }>(`/regulatory-documents${qs ? `?${qs}` : ''}`);
    },
    get: (id: string) => this.request<any>(`/regulatory-documents/${id}`),
    getFileUrl: (id: string) => `${API_BASE}/regulatory-documents/${id}/file`,
    upload: async (file: File, metadata: { title: string; description?: string; category?: string; region?: string; regulationId?: string; tags?: string[] }) => {
      const formData = new FormData();
      formData.append('file', file);
      Object.entries(metadata).forEach(([k, v]) => {
        if (v !== undefined) formData.append(k, typeof v === 'string' ? v : JSON.stringify(v));
      });
      const resp = await fetch(`${API_BASE}/regulatory-documents/upload`, {
        method: 'POST',
        body: formData,
      });
      if (!resp.ok) throw new Error(await resp.text());
      return resp.json();
    },
    update: (id: string, data: any) => this.request<any>(`/regulatory-documents/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => this.request<any>(`/regulatory-documents/${id}`, { method: 'DELETE' }),
    linkChecklist: (docId: string, checklistItemId: string, pages?: string, note?: string) =>
      this.request<any>(`/regulatory-documents/${docId}/link`, { method: 'POST', body: JSON.stringify({ checklistItemId, pages, note }) }),
    unlinkChecklist: (docId: string, checklistItemId: string) =>
      this.request<any>(`/regulatory-documents/${docId}/unlink`, { method: 'POST', body: JSON.stringify({ checklistItemId }) }),
    forChecklist: (checklistItemId: string) => this.request<any[]>(`/regulatory-documents/for-checklist/${checklistItemId}`),
  };
}

export const api = new ApiClient();
