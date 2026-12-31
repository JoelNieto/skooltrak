import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { QuizListQueryDto } from './dto/quiz-list-query.dto';
import { CopyQuizInput, CreateQuizInput, ScheduleQuizInput, UpdateQuizInput } from './dto/quiz.input';
import { QuizDetail, QuizListPage, QuizRemoved } from './entities/quiz.entity';
import { QuizzesService } from './quizzes.service';

/**
 * The staff's quizzes (ACA-004): a teacher's courses, or all the organization's for an administrator.
 * Every answer carries the answer key, so students have no route here (BR .11).
 */
@ApiTags('quizzes')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_QUIZZES)
@Controller('v1/quizzes')
export class QuizzesController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Get()
  @ApiOperation({ summary: 'List quizzes (FR-ACA-004.1)' })
  @ApiOkResponse({ type: QuizListPage })
  findAll(@Req() req: AuthenticatedRequest, @Query() query: QuizListQueryDto): Promise<QuizListPage> {
    return this.quizzesService.findAll(req.user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'A quiz with its questions and answer key' })
  @ApiOkResponse({ type: QuizDetail })
  findOne(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<QuizDetail> {
    return this.quizzesService.findOne(req.user, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a draft (FR-ACA-004.2)' })
  @ApiCreatedResponse({ type: QuizDetail })
  create(@Req() req: AuthenticatedRequest, @Body() input: CreateQuizInput): Promise<QuizDetail> {
    return this.quizzesService.create(req.user, input);
  }

  @Post(':id/copy')
  @ApiOperation({ summary: 'Copy a quiz, as a draft, to a course (FR-ACA-004.5)' })
  @ApiCreatedResponse({ type: QuizDetail })
  copy(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: CopyQuizInput): Promise<QuizDetail> {
    return this.quizzesService.copy(req.user, id, input);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Save a quiz; `questions`, when sent, is the whole list' })
  @ApiOkResponse({ type: QuizDetail })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() input: UpdateQuizInput,
  ): Promise<QuizDetail> {
    return this.quizzesService.update(req.user, id, input);
  }

  @Put(':id/schedules')
  @ApiOperation({ summary: 'Schedule one or more class groups of the course (FR-ACA-004.6, .7)' })
  @ApiOkResponse({ type: QuizDetail })
  schedule(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() input: ScheduleQuizInput,
  ): Promise<QuizDetail> {
    return this.quizzesService.schedule(req.user, id, input);
  }

  @Delete(':id/schedules/:classGroupId')
  @ApiOperation({ summary: 'Remove a group’s schedule (FR-ACA-004.7)' })
  @ApiOkResponse({ type: QuizDetail })
  unschedule(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('classGroupId') classGroupId: string,
  ): Promise<QuizDetail> {
    return this.quizzesService.unschedule(req.user, id, classGroupId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a quiz with no answers (BR .6)' })
  @ApiOkResponse({ type: QuizRemoved })
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<QuizRemoved> {
    return this.quizzesService.remove(req.user, id);
  }
}
