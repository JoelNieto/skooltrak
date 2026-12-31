import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GradeQuizAnswerInput } from './dto/quiz-grading.input';
import { QuizGradedAnswer } from './entities/quiz-grading.entity';
import { QuizGradingService } from './quiz-grading.service';

/** The staff's grading of one answer (ACA-004 FR .14, .16), with the reach of the quiz routes. */
@ApiTags('quizzes')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_QUIZZES)
@Controller('v1/quiz-answers')
export class QuizAnswersController {
  constructor(private readonly gradingService: QuizGradingService) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Grade an answer of a handed-in attempt, or change its grade (BR .12)' })
  @ApiOkResponse({ type: QuizGradedAnswer })
  grade(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() input: GradeQuizAnswerInput,
  ): Promise<QuizGradedAnswer> {
    return this.gradingService.grade(req.user, id, input);
  }
}
