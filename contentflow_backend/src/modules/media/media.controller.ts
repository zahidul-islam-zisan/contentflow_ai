import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { CreateMediaAssetDto } from './dto/create-media-asset.dto.js';
import { ListMediaAssetsDto } from './dto/list-media-assets.dto.js';
import {
  MediaAssetResponseDto,
  PaginatedMediaAssetsResponseDto,
} from './dto/media-response.dto.js';
import { UploadMediaDto } from './dto/upload-media.dto.js';
import {
  MAX_UPLOAD_FILE_BYTES,
  type UploadedBinaryFile,
} from './local-file-storage.util.js';
import { MediaService } from './media.service.js';

@ApiTags('Media')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_FILE_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload a local image, video, or document binary file and register MediaAsset metadata',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        altText: { type: 'string', maxLength: 500 },
        width: { type: 'integer', minimum: 1, maximum: 50000 },
        height: { type: 'integer', minimum: 1, maximum: 50000 },
      },
    },
  })
  @ApiCreatedResponse({ type: MediaAssetResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiPayloadTooLargeResponse({ type: ErrorResponseDto })
  upload(
    @CurrentUser('id') userId: string,
    @UploadedFile() file: UploadedBinaryFile | undefined,
    @Body() dto: UploadMediaDto,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaService.uploadLocalFile(userId, file, dto);
  }

  @Public()
  @Get('files/:storageKey')
  @ApiOperation({
    summary: 'Serve an uploaded local media binary safely by UUID storageKey',
  })
  @ApiOkResponse({ description: 'Binary media stream' })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async serveFile(
    @Param('storageKey') storageKey: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.mediaService.openLocalFile(storageKey);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', file.dispositionHeader);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(file.stream);
  }

  @Post()
  @ApiOperation({
    summary: 'Register media asset metadata for reuse across content',
  })
  @ApiCreatedResponse({ type: MediaAssetResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  register(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateMediaAssetDto,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaService.register(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List registered media assets for the current user',
  })
  @ApiOkResponse({ type: PaginatedMediaAssetsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: ListMediaAssetsDto,
  ): Promise<PaginatedMediaAssetsResponseDto> {
    return this.mediaService.list(userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve a single media asset by ID' })
  @ApiOkResponse({ type: MediaAssetResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaService.findOne(userId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a registered media asset and its content links',
  })
  @ApiNoContentResponse({ description: 'Media asset deleted' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.mediaService.remove(userId, id);
  }
}
