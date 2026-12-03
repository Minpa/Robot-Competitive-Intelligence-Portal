/**
 * 추출·정리 계열 LLM 호출의 기본 모델 — 여러 서비스가 같은 기본값을 쓰도록 한곳에 둔다.
 *
 * 모델 식별자 문자열은 anthropic-models.ts 에만 있다. 여기서는 그 상수를 가리키기만 한다
 * (새 파일에 식별자를 다시 적지 않기 위해).
 */

import { HAIKU_4_5_MODEL } from './anthropic-models.js';

/** 기사·영상 텍스트에서 정해진 필드를 뽑는 작업의 기본 모델 (스펙 보강, 수요 사례 추출) */
export const DEFAULT_EXTRACTION_MODEL = HAIKU_4_5_MODEL;
