import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { QuizGradebookSettingsInput, SendQuizGradesInput } from './dto/quiz-gradebook.input';
import { QuizKeyInput } from './dto/quiz-grading.input';
import { QuizListQueryDto, SharedQuizListQueryDto } from './dto/quiz-list-query.dto';
import {
  CopyQuizInput,
  CreateQuizInput,
  QuizExtensionInput,
  ScheduleQuizInput,
  UpdateQuizInput,
} from './dto/quiz.input';
import { QuizGradebook } from './entities/quiz-gradebook.entity';
import { QuizKeyEffect, QuizToGrade } from './entities/quiz-grading.entity';
import { QuizAttemptDetail, QuizResults } from './entities/quiz-results.entity';
import { QuizDetail, QuizListPage, QuizRemoved, SharedQuizDetail, SharedQuizListPage } from './entities/quiz.entity';
import { AlsoManagesGrades } from './also-manages-grades.guard';
import { QuizExtensionsService } from './quiz-extensions.service';
import { QuizGradebookService } from './quiz-gradebook.service';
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
    private readonly gradebookService: QuizGradebookService,
    private readonly extensionsService: QuizExtensionsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List quizzes (FR-ACA-004.1)' })
  @ApiOkResponse({ type: QuizListPage })
  findAll(@Req() req: AuthenticatedRequest, @Query() query: QuizListQueryDto): Promise<QuizListPage> {
    return this.quizzesService.findAll(req.user, query);
  }

  // Before ':id', which would take "shared" for a quiz.
  @Get('shared')
  @ApiOperation({ summary: 'Quizzes other teachers of the school shared (FR-ACA-004.24)' })
  @ApiOkResponse({ type: SharedQuizListPage })
  findShared(@Req() req: AuthenticatedRequest, @Query() query: SharedQuizListQueryDto): Promise<SharedQuizListPage> {
    return this.quizzesService.findShared(req.user, query);
  }

  @Get('shared/:id')
  @ApiOperation({ summary: 'A shared quiz to read, with its answer key (FR-ACA-004.24, BR .21)' })
  @ApiOkResponse({ type: SharedQuizDetail })
  findOneShared(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<SharedQuizDetail> {
    return this.quizzesService.findOneShared(req.user, id);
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

  @Post(':id/extensions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Give a student more time or another chance, or change it (FR-ACA-004.22)' })
  @ApiOkResponse({ type: QuizResults })
  extend(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() input: QuizExtensionInput,
  ): Promise<QuizResults> {
    return this.extensionsService.give(req.user, id, input);
  }

  @Delete(':id/extensions/:extensionId')
  @ApiOperation({ summary: 'Take back one whose attempt wasn’t started (FR-ACA-004.22)' })
  @ApiOkResponse({ type: QuizResults })
  takeBack(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('extensionId') extensionId: string,
  ): Promise<QuizResults> {
    return this.extensionsService.takeBack(req.user, id, extensionId);
  }

  @Get(':id/gradebook')
  @UseGuards(AlsoManagesGrades)
  @ApiOperation({ summary: 'What sending the scores to the gradebook would change (FR-ACA-004.18, .19)' })
  @ApiOkResponse({ type: QuizGradebook })
  gradebook(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<QuizGradebook> {
    return this.gradebookService.gradebook(req.user, id);
  }

  @Patch(':id/gradebook')
  @UseGuards(AlsoManagesGrades)
  @ApiOperation({ summary: 'Whether the quiz counts, with its category and period (FR-ACA-004.18)' })
  @ApiOkResponse({ type: QuizGradebook })
  gradebookSettings(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() input: QuizGradebookSettingsInput,
  ): Promise<QuizGradebook> {
    return this.gradebookService.settings(req.user, id, input);
  }

  @Post(':id/gradebook')
  @HttpCode(200)
  @UseGuards(AlsoManagesGrades)
  @ApiOperation({ summary: 'Send the chosen scores to the quiz’s column (FR-ACA-004.18, .19; BR .17)' })
  @ApiOkResponse({ type: QuizGradebook })
  sendGrades(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() input: SendQuizGradesInput,
  ): Promise<QuizGradebook> {
    return this.gradebookService.send(req.user, id, input);
  }

  @Post()
  @ApiOperation({ summary: 'Create a draft (FR-ACA-004.2)' })
  @ApiCreatedResponse({ type: QuizDetail })
  create(@Req() req: AuthenticatedRequest, @Body() input: CreateQuizInput): Promise<QuizDetail> {
    return this.quizzesService.create(req.user, input);
  }

  @Post(':id/copy')
  @ApiOperation({ summary: 'Copy a quiz of one’s own or a shared one, as a private draft, to a course (FR-ACA-004.5, .24)' })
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
