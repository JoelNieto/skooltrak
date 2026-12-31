import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../home/home-time';
import { PrismaModule } from '../prisma.module';
import { QuizDeadlinesService } from './quiz-deadlines.service';
import { QuizResultsService } from './quiz-results.service';
import { QuizzesController } from './quizzes.controller';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesController } from './student-quizzes.controller';
import { StudentQuizzesService } from './student-quizzes.service';

@Module({
  controllers: [QuizzesController, StudentQuizzesController],
  providers: [
    QuizzesService,
    QuizResultsService,
    StudentQuizzesService,
    QuizDeadlinesService,
    { provide: CLOCK, useValue: systemClock },
  ],
  imports: [PrismaModule],
})
export class QuizzesModule {}
