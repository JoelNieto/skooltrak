import { Module } from '@nestjs/common';
import { GradesModule } from '../grades/grades.module';
import { CLOCK, systemClock } from '../home/home-time';
import { PrismaModule } from '../prisma.module';
import { QuizAnswersController } from './quiz-answers.controller';
import { QuizDeadlinesService } from './quiz-deadlines.service';
import { QuizExtensionsService } from './quiz-extensions.service';
import { QuizGradebookService } from './quiz-gradebook.service';
import { QuizGradingService } from './quiz-grading.service';
import { QuizResultsService } from './quiz-results.service';
import { QuizzesController } from './quizzes.controller';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesController } from './student-quizzes.controller';
import { StudentQuizzesService } from './student-quizzes.service';

@Module({
  controllers: [QuizzesController, QuizAnswersController, StudentQuizzesController],
  providers: [
    QuizzesService,
    QuizResultsService,
    QuizExtensionsService,
    QuizGradingService,
    QuizGradebookService,
    StudentQuizzesService,
    QuizDeadlinesService,
    { provide: CLOCK, useValue: systemClock },
  ],
  imports: [PrismaModule, GradesModule],
})
export class QuizzesModule {}
