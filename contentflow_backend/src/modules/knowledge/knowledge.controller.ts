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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { UploadedBinaryFile } from '../media/local-file-storage.util.js';
import { MAX_KNOWLEDGE_UPLOAD_BYTES } from './document-extractor.util.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import {
  CreateKnowledgeSourceDto,
  KnowledgeRetrievalMatchDto,
  KnowledgeSourceDetailResponseDto,
  ListKnowledgeSourcesDto,
  PaginatedKnowledgeSourcesResponseDto,
  SearchKnowledgeQueryDto,
  UpdateKnowledgeSourceDto,
} from './dto/knowledge.dto.js';
import { KnowledgeService } from './knowledge.service.js';

@ApiTags('Knowledge Base')
@ApiBearerAuth('bearer')
@ApiUnauthorizedResponse({
  description: 'Missing or invalid access token',
  type: ErrorResponseDto,
})
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Post('sources')
  @ApiOperation({
    summary:
      'Create and chunk a Knowledge Base source for RAG AI customer replies',
  })
  @ApiCreatedResponse({ type: KnowledgeSourceDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateKnowledgeSourceDto,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    return this.knowledgeService.create(userId, dto);
  }

  @Post('sources/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_KNOWLEDGE_UPLOAD_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload a TXT, MD, PDF, or DOCX file, auto-extract text, chunk, and vector-index it',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        title: { type: 'string', maxLength: 200 },
      },
    },
  })
  @ApiCreatedResponse({ type: KnowledgeSourceDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  uploadDocument(
    @CurrentUser('id') userId: string,
    @UploadedFile() file: UploadedBinaryFile | undefined,
    @Body('title') title?: string,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    return this.knowledgeService.uploadDocumentSource(userId, file, title);
  }

  @Get('sources')
  @ApiOperation({
    summary:
      'List Knowledge Base sources with filtering, search, pagination, and index summary',
  })
  @ApiOkResponse({ type: PaginatedKnowledgeSourcesResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: ListKnowledgeSourcesDto,
  ): Promise<PaginatedKnowledgeSourcesResponseDto> {
    return this.knowledgeService.list(userId, query);
  }

  @Get('retrieve')
  @ApiOperation({
    summary: 'Retrieve ranked Knowledge Base chunks matching a query string',
  })
  @ApiOkResponse({ type: [KnowledgeRetrievalMatchDto] })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  retrieve(
    @CurrentUser('id') userId: string,
    @Query() query: SearchKnowledgeQueryDto,
  ): Promise<KnowledgeRetrievalMatchDto[]> {
    return this.knowledgeService.retrieveRelevantChunks(userId, query);
  }

  @Get('sources/:id')
  @ApiOperation({
    summary: 'Get a Knowledge Base source along with its generated chunks',
  })
  @ApiOkResponse({ type: KnowledgeSourceDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    return this.knowledgeService.findOne(userId, id);
  }

  @Patch('sources/:id')
  @ApiOperation({
    summary:
      'Update a Knowledge Base source and re-chunk content automatically when changed',
  })
  @ApiOkResponse({ type: KnowledgeSourceDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateKnowledgeSourceDto,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    return this.knowledgeService.update(userId, id, dto);
  }

  @Post('sources/:id/reindex')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rebuild chunks and mark a Knowledge Base source as INDEXED',
  })
  @ApiOkResponse({ type: KnowledgeSourceDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  reindex(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    return this.knowledgeService.reindex(userId, id);
  }

  @Delete('sources/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a Knowledge Base source and its chunks' })
  @ApiNoContentResponse({ description: 'Knowledge source deleted' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.knowledgeService.remove(userId, id);
  }
}
