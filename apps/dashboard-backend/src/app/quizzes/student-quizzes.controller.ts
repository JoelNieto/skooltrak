import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { StudentQuizQueryDto } from './dto/student-quiz-query.dto';
import { SaveQuizAnswerInput } from './dto/student-quiz.input';
import { StudentQuizAnswerSaved, StudentQuizDetail, StudentQuizList } from './entities/student-quiz.entity';
import { StudentQuizzesService } from './student-quizzes.service';

/** The signed-in student's quizzes (ACA-004). Apart from the staff's routes, which carry the answer key. */
@ApiTags('my-quizzes')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_QUIZZES)
@Controller('v1/me')
export class StudentQuizzesController {
  constructor(private readonly quizzes: StudentQuizzesService) {}

  @Get('quizzes')
  @ApiOperation({ summary: 'My quizzes: open, upcoming and past (FR-ACA-004.8)' })
  @ApiOkResponse({ type: StudentQuizList })
  findAll(@Req() req: AuthenticatedRequest, @Query() query: StudentQuizQueryDto): Promise<StudentQuizList> {
    return this.quizzes.findAll(req.user, query.soon === 'true');
  }

  @Get('quizzes/:id')
  @ApiOperation({ summary: 'One of my quizzes, before, during and after (FR-ACA-004.9)' })
  @ApiOkResponse({ type: StudentQuizDetail })
  findOne(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<StudentQuizDetail> {
    return this.quizzes.findOne(req.user, id);
  }

  @Post('quizzes/:id/attempt')
  @HttpCode(200)
  @ApiOperation({ summary: 'Start a quiz, or go on with it (FR-ACA-004.9, .10)' })
  @ApiOkResponse({ type: StudentQuizDetail })
  start(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<StudentQuizDetail> {
    return this.quizzes.start(req.user, id);
  }

  @Put('quiz-attempts/:id/answers/:questionId')
  @ApiOperation({ summary: 'Save the answer to one question (FR-ACA-004.10)' })
  @ApiOkResponse({ type: StudentQuizAnswerSaved })
  saveAnswer(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @Body() input: SaveQuizAnswerInput,
  ): Promise<StudentQuizAnswerSaved> {
    return this.quizzes.saveAnswer(req.user, id, questionId, input);
  }

  @Post('quiz-attempts/:id/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hand a quiz in (FR-ACA-004.12)' })
  @ApiOkResponse({ type: StudentQuizDetail })
  submit(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<StudentQuizDetail> {
    return this.quizzes.submit(req.user, id);
  }
}
