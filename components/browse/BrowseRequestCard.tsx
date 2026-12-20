import { FeedRequestCard } from '@/components/request/FeedRequestCard';
import type { RequestCardSafetyProps } from '@/components/request/request-card-safety';

import type { BrowseRequest } from '@/lib/types/home';

export interface BrowseRequestCardProps {
  request: BrowseRequest;
  onPress?: () => void;
  safetyMenu?: RequestCardSafetyProps;
}

export function BrowseRequestCard({ request, onPress, safetyMenu }: BrowseRequestCardProps) {
  return (
    <FeedRequestCard
      id={request.id}
      name={request.name}
      initial={request.initial}
      avatarColor={request.avatarColor}
      avatarUrl={request.avatarUrl}
      categoryLabel={request.categoryLabel}
      text={request.text}
      excerpt={request.excerpt}
      raised={request.raised}
      goal={request.goal}
      percent={request.percent}
      evidenceCount={request.evidenceCount}
      reactionCount={request.reactionCount}
      commentCount={request.commentCount}
      ownerUserId={request.ownerUserId}
      canDonate={request.canDonate}
      badge={request.badge}
      ownerKycVerified={request.ownerKycVerified}
      approved={request.approved}
      begStatus={request.begStatus}
      allowReshare={request.allowReshare}
      safetyMenu={safetyMenu}
      onOpen={onPress}
    />
  );
}
