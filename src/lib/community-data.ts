export type CommunityCategory = "all" | "apt" | "redev" | "sub" | "region";

export interface CommunityPoll {
  id: string;
  question: string;
  options: {
    id: string;
    text: string;
    votes: number;
  }[];
  totalVotes: number;
  userVotedOptionId?: string;
}

export interface CommunityComment {
  id: string;
  author: string;
  badge?: string;
  content: string;
  createdAt: string;
  likes: number;
  /** 답글 (한 단계까지만) */
  replies?: CommunityComment[];
}

export interface CommunityPost {
  id: string;
  category: "apt" | "redev" | "sub" | "region";
  categoryLabel: string;
  subBadge?: string; // 예: [임장기], [실거주후기], [조합소식], [청약고민], [학군/교통]
  title: string;
  content: string;
  author: string;
  authorBadge?: string; // 예: 실거주인증, 조합원, 청약대기, 부동산전문가
  createdAt: string;
  views: number;
  likes: number;
  userLiked?: boolean;
  comments: CommunityComment[];
  tags: string[];
  images?: string[]; // 첨부 이미지 목록 (경량 WebP 포맷)
  // 데이터 연동 (단지/분양/재개발 메타정보 태그)
  linkedData?: {
    type: "apt" | "sub" | "redev" | "region";
    name: string;
    location: string;
    extraInfo?: string; // 예: "최근 실거래 18.5억" or "분양가 8.4억" or "관리처분인가"
    linkHref?: string;
  };
  poll?: CommunityPoll;
  isHot?: boolean;
  isNotice?: boolean;
  /** "server": 서버에 저장돼 모든 이용자에게 보이는 글. 없으면 이 브라우저의 예시·로컬 글. */
  source?: "server";
}

export const COMMUNITY_CATEGORIES = [
  { id: "all" as const, label: "전체 피드", icon: "🔥", desc: "모든 부동산 실시간 토론" },
  { id: "apt" as const, label: "아파트 찾기", icon: "🏢", desc: "실거주 후기, 임장기, 층간소음, 급매 정보" },
  { id: "redev" as const, label: "재개발·정비", icon: "🔨", desc: "조합원 소식, 시공사, 사업시행/관리처분인가" },
  { id: "sub" as const, label: "분양·청약톡", icon: "🏗️", desc: "청약 가점, 특공 자격, 무순위 줍줍, 완판 예측" },
  { id: "region" as const, label: "지역·상권·학군", icon: "📍", desc: "GTX/교통 호재, 학원가, 상권, 동네 이야기" },
];

/** 예전에 코드에 넣어 두었던 예시 글. 실제 회원 글이 아니므로 어디에도 보여 주지 않는다. */
export const SAMPLE_POST_IDS = new Set(["post-1","post-2","post-3","post-4","post-5","post-6","post-7","post-apt-1","post-redev-29","post-redev-28"]);

export const COMMUNITY_TOP_TAGS = [
  "#무순위줍줍",
  "#임장후기",
  "#청약가점",
  "#조합원소식",
  "#GTX호재",
  "#동탄역",
  "#성수전략정비",
  "#마래푸",
  "#학군지비교",
  "#올수리인테리어",
];
