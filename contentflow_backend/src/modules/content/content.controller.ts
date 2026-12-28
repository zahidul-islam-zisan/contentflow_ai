import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { AttachMediaDto } from '../media/dto/attach-media.dto.js';
import { ContentMediaResponseDto } from '../media/dto/media-response.dto.js';
import { MediaService } from '../media/media.service.js';
import { ContentService } from './content.service.js';
import {
  ContentDetailResponseDto,
  ContentResponseDto,
  ContentVariantResponseDto,
  ContentVersionResponseDto,
  PaginatedContentResponseDto,
} from './dto/content-response.dto.js';
import { CreateContentDto } from './dto/create-content.dto.js';
import { CreateContentVariantsDto } from './dto/create-variants.dto.js';
import { CreateContentVersionDto } from './dto/create-version.dto.js';
import { ListContentDto } from './dto/list-content.dto.js';
import { UpdateContentDto } from './dto/update-content.dto.js';
import {
  ListVariantsDto,
  RegenerateVariantDto,
  UpdateVariantDto,
} from './dto/variant-operations.dto.js';

@ApiTags('Content')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('content')
export class ContentController {
  constructor(
    private readonly contentService: ContentService,
    private readonly mediaService: MediaService,
  ) {}

  /* ----------------------------- Content CRUD ----------------------------- */

  @Post()
  @ApiOperation({
    summary: 'Create content and automatically create Version 1',
  })
  @ApiCreatedResponse({ type: ContentDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    description: 'Slug already exists',
    type: ErrorResponseDto,
  })
  create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateContentDto,
  ): Promise<ContentDetailResponseDto> {
    return this.contentService.create(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List content with pagination, search, and filters',
  })
  @ApiOkResponse({ type: PaginatedContentResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: ListContentDto,
  ): Promise<PaginatedContentResponseDto> {
    return this.contentService.list(userId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get content details including current version, variants, and media',
  })
  @ApiOkResponse({ type: ContentDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ContentDetailResponseDto> {
    return this.contentService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Update content (versioned field changes create a new immutable version and outdate active variants; status-only updates do not)',
  })
  @ApiOkResponse({ type: ContentDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateContentDto,
  ): Promise<ContentDetailResponseDto> {
    return this.contentService.update(userId, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Archive content (preserves slug and historical snapshots)',
  })
  @ApiOkResponse({ type: ContentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  archive(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ContentResponseDto> {
    return this.contentService.archive(userId, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore archived content back to DRAFT status' })
  @ApiOkResponse({ type: ContentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  restoreContent(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ContentResponseDto> {
    return this.contentService.restoreContent(userId, id);
  }

  /* --------------------------- Version History ---------------------------- */

  @Get(':id/versions')
  @ApiOperation({ summary: 'List immutable version history for content' })
  @ApiOkResponse({ type: [ContentVersionResponseDto] })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  listVersions(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ContentVersionResponseDto[]> {
    return this.contentService.listVersions(userId, id);
  }

  @Get(':id/versions/:versionId')
  @ApiOperation({ summary: 'Retrieve a specific content version snapshot' })
  @ApiOkResponse({ type: ContentVersionResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findVersion(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ): Promise<ContentVersionResponseDto> {
    return this.contentService.findVersion(userId, id, versionId);
  }

  @Post(':id/versions')
  @ApiOperation({ summary: 'Create a new immutable content version snapshot' })
  @ApiCreatedResponse({ type: ContentDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  createVersion(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateContentVersionDto,
  ): Promise<ContentDetailResponseDto> {
    return this.contentService.createVersion(userId, id, dto);
  }

  @Post(':id/versions/:versionId/restore')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Restore an older version snapshot by creating a new version from it',
  })
  @ApiCreatedResponse({ type: ContentDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  restoreVersion(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ): Promise<ContentDetailResponseDto> {
    return this.contentService.restoreVersion(userId, id, versionId);
  }

  /* ------------------------------ Variants -------------------------------- */

  @Post(':id/variants')
  @ApiOperation({
    summary: 'Create platform variants only for selected platforms',
  })
  @ApiCreatedResponse({ type: [ContentVariantResponseDto] })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  createVariants(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateContentVariantsDto,
  ): Promise<ContentVariantResponseDto[]> {
    return this.contentService.createVariants(userId, id, dto);
  }

  @Get(':id/variants')
  @ApiOperation({ summary: 'List variants belonging to content' })
  @ApiOkResponse({ type: [ContentVariantResponseDto] })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  listVariants(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListVariantsDto,
  ): Promise<ContentVariantResponseDto[]> {
    return this.contentService.listVariants(userId, id, query);
  }

  @Get(':id/variants/:variantId')
  @ApiOperation({ summary: 'Retrieve a specific content variant' })
  @ApiOkResponse({ type: ContentVariantResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findVariant(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<ContentVariantResponseDto> {
    return this.contentService.findVariant(userId, id, variantId);
  }

  @Patch(':id/variants/:variantId')
  @ApiOperation({ summary: 'Update a DRAFT or READY platform variant' })
  @ApiOkResponse({ type: ContentVariantResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  updateVariant(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateVariantDto,
  ): Promise<ContentVariantResponseDto> {
    return this.contentService.updateVariant(userId, id, variantId, dto);
  }

  @Post(':id/variants/:variantId/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a platform variant' })
  @ApiOkResponse({ type: ContentVariantResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  archiveVariant(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<ContentVariantResponseDto> {
    return this.contentService.archiveVariant(userId, id, variantId);
  }

  @Post(':id/variants/:variantId/regenerate')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Regenerate a platform variant by archiving the previous variant and creating a replacement',
  })
  @ApiCreatedResponse({ type: ContentVariantResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  regenerateVariant(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: RegenerateVariantDto,
  ): Promise<ContentVariantResponseDto> {
    return this.contentService.regenerateVariant(userId, id, variantId, dto);
  }

  /* -------------------------------- Media --------------------------------- */

  @Get(':id/media')
  @ApiOperation({
    summary: 'List media attached to content or a specific variant',
  })
  @ApiQuery({ name: 'variantId', required: false, type: String })
  @ApiOkResponse({ type: [ContentMediaResponseDto] })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  listMedia(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('variantId', new ParseUUIDPipe({ optional: true }))
    variantId?: string,
  ): Promise<ContentMediaResponseDto[]> {
    return this.mediaService.listForContent(userId, id, variantId);
  }

  @Post(':id/media')
  @ApiOperation({
    summary:
      'Attach an owned MediaAsset to either Content or one of its ContentVariants',
  })
  @ApiCreatedResponse({ type: ContentMediaResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  attachMedia(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AttachMediaDto,
  ): Promise<ContentMediaResponseDto> {
    return this.mediaService.attachToTarget(userId, id, dto);
  }

  @Delete(':id/media/:mediaId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({
    name: 'mediaId',
    description:
      'ContentMedia association UUID (does not delete the reusable MediaAsset)',
  })
  @ApiOperation({
    summary: 'Detach a media association without deleting the MediaAsset',
  })
  @ApiNoContentResponse({ description: 'Media association removed' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  detachMedia(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ): Promise<void> {
    return this.mediaService.detach(userId, id, mediaId);
  }
}
