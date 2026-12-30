import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { HUB_SETUPS, HubSetup } from '../hub-bundle.builder';

/** POST /edge-nodes/provision body (restaurant-admin, EDGE_MANAGE). */
export class ProvisionHubDto {
  @ApiProperty({ description: 'The branch this hub will serve.' })
  @IsString()
  @MinLength(1)
  branchId!: string;

  @ApiProperty({ description: 'Human-friendly hub name, e.g. "Kitchen hub".' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({
    description:
      'Cloud API base the hub syncs from, e.g. https://your-server/api. The ' +
      'admin sends its own origin; leave blank only if the hub will be pointed later.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  cloudUrl?: string;

  @ApiPropertyOptional({
    enum: HUB_SETUPS,
    description:
      'How the hub is set up: `docker` (default; run scripts around docker compose) ' +
      'or `native` (Windows only, no Docker; one installer).',
  })
  @IsOptional()
  @IsIn(HUB_SETUPS)
  setup?: HubSetup;
}

export class ProvisionHubFile {
  @ApiProperty({ description: 'File path inside the downloaded zip.' })
  path!: string;
  @ApiProperty({ description: 'Full file contents.' })
  content!: string;
}

/** POST /edge-nodes/provision response — the ready-to-run bundle. Secrets ONCE. */
export class ProvisionHubResponse {
  @ApiProperty() nodeId!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Suggested download file name for the zip.' })
  bundleName!: string;
  @ApiProperty({
    type: [ProvisionHubFile],
    description: 'Files to place in the zip. Contain secrets — shown ONCE, not re-fetchable.',
  })
  files!: ProvisionHubFile[];
}
