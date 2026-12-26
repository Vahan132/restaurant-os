import { ApiProperty } from '@nestjs/swagger';

/** SIGNUP-APPROVAL-1 */
export class SignupReviewResponse {
  @ApiProperty() organizationId!: string;
  @ApiProperty() organizationName!: string;
  @ApiProperty({ nullable: true, type: String }) subscriptionStatus!: string | null;
  @ApiProperty({ nullable: true, type: String }) planName!: string | null;
  @ApiProperty({ nullable: true, type: String }) restaurantName!: string | null;
  @ApiProperty({ nullable: true, type: String }) restaurantSlug!: string | null;
  @ApiProperty({ nullable: true, type: String }) restaurantLanguage!: string | null;
  @ApiProperty({ nullable: true, type: String }) ownerName!: string | null;
  @ApiProperty({ nullable: true, type: String }) ownerEmail!: string | null;
  @ApiProperty({
    nullable: true,
    type: Boolean,
    description: 'null = account did not come from self-serve signup.',
  })
  ownerEmailVerified!: boolean | null;
  @ApiProperty({
    nullable: true,
    type: Boolean,
    description: 'Set on approve: approval email sent.',
  })
  ownerNotified!: boolean | null;
}
