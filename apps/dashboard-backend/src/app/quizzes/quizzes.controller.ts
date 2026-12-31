import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { QuizKeyInput } from './dto/quiz-grading.input';
import { QuizListQueryDto } from './dto/quiz-list-query.dto';
import { CopyQuizInput, CreateQuizInput, ScheduleQuizInput, UpdateQuizInput } from './dto/quiz.input';
import { QuizKeyEffect, QuizToGrade } from './entities/quiz-grading.entity';
import { QuizAttemptDetail, QuizResults } from './entities/quiz-results.entity';
import { QuizDetail, QuizListPage, QuizRemoved } from './entities/quiz.entity';
import { QuizGradingService } from './quiz-grading.service';
import { QuizResultsService } from './quiz-results.service';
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
  constructor(
    private readonly quizzesService: QuizzesService,
    private readonly resultsService: QuizResultsService,
    private readonly gradingService: QuizGradingService,
  ) {}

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

  @Get(':id/results')
  @ApiOperation({ summary: 'How one scheduled group did, the first by name unless said (FR-ACA-004.15)' })
  @ApiQuery({ name: 'classGroupId', required: false })
  @ApiOkResponse({ type: QuizResults })
  results(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('classGroupId') classGroupId?: string,
  ): Promise<QuizResults> {
    return this.resultsService.results(req.user, id, classGroupId);
  }

  @Get(':id/attempts/:attemptId')
  @ApiOperation({ summary: 'One handed-in attempt with its answers (FR-ACA-004.15)' })
  @ApiOkResponse({ type: QuizAttemptDetail })
  attempt(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('attemptId') attemptId: string,
  ): Promise<QuizAttemptDetail> {
    return this.resultsService.attempt(req.user, id, attemptId);
  }

  @Get(':id/to-grade')
  @ApiOperation({ summary: 'The written answers of one group, question by question (FR-ACA-004.14)' })
  @ApiQuery({ name: 'classGroupId', required: false })
  @ApiQuery({ name: 'questionId', required: false })
  @ApiOkResponse({ type: QuizToGrade })
  toGrade(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('classGroupId') classGroupId?: string,
    @Query('questionId') questionId?: string,
  ): Promise<QuizToGrade> {
    return this.gradingService.toGrade(req.user, id, classGroupId, questionId);
  }

  @Post(':id/questions/:questionId/key/preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'What correcting the answer key would change; writes nothing (FR-ACA-004.16)' })
  @ApiOkResponse({ type: QuizKeyEffect })
  previewKey(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @Body() input: QuizKeyInput,
  ): Promise<QuizKeyEffect> {
    return this.gradingService.previewKey(req.user, id, questionId, input);
  }

  @Put(':id/questions/:questionId/key')
  @ApiOperation({ summary: 'Correct the answer key and grade the question again (FR-ACA-004.16, BR .12)' })
  @ApiOkResponse({ type: QuizKeyEffect })
  correctKey(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @Body() input: QuizKeyInput,
  ): Promise<QuizKeyEffect> {
    return this.gradingService.correctKey(req.user, id, questionId, input);
  }

  @Post(':id/schedules/:classGroupId/publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish a group’s results (FR-ACA-004.17, BR .13)' })
  @ApiOkResponse({ type: QuizResults })
  publish(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('classGroupId') classGroupId: string,
  ): Promise<QuizResults> {
    return this.resultsService.publish(req.user, id, classGroupId);
  }

  @Delete(':id/schedules/:classGroupId/publish')
  @ApiOperation({ summary: 'Take a group’s published results back; administrators only (BR .13)' })
  @ApiOkResponse({ type: QuizResults })
  unpublish(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('classGroupId') classGroupId: string,
  ): Promise<QuizResults> {
    return this.resultsService.unpublish(req.user, id, classGroupId);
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
